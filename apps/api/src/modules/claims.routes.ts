import crypto from 'node:crypto';
import { Router, Request, Response, NextFunction } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { pool, query, withTransaction, writeAuditLog } from '../db/pool';
import { AppError } from '../lib/errors';
import { metrics } from '../lib/metrics';
import { authenticate, requireRoles } from '../middleware/auth';
import { idempotentMutation } from '../middleware/idempotency';
import { callRatingEngine } from '../integrations/analyticsClient';
import {
  ALLOWED_MIME_TYPES,
  uploadEvidenceObject,
  createSignedDownloadUrl,
} from '../integrations/storageClient';
import { enqueueWorkflowJob } from '../integrations/notificationQueue';
import { ClaimStatus, canTransitionClaim } from './claims/stateMachine';

const router = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
});

interface EligibilityResponse {
  eligible: boolean;
  completeness_passed: boolean;
  rule_version: string;
  reasons: string[];
  missing_documents: string[];
  remaining_coverage_before_claim: string;
  deductible_applied: string;
  recommended_payable_amount: string;
  capped_by_limit: boolean;
}

const createClaimSchema = z.object({
  policyId: z.string().uuid(),
  incidentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  incidentCategory: z.string().min(2).max(64),
  incidentLocation: z.string().min(3).max(255),
  description: z.string().min(15).max(2000),
  claimedAmount: z.number().positive(),
});

router.get('/', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const isPolicyholder = req.user!.role === 'POLICYHOLDER';
    const status = typeof req.query.status === 'string' ? req.query.status.toUpperCase() : null;
    const result = await query(
      `SELECT c.*, p.policy_number, p.coverage_limit, p.deductible, pr.name AS product_name,
              pr.line_of_business, u.full_name AS policyholder_name,
              off.full_name AS assigned_officer_name,
              (SELECT COUNT(*)::int FROM claim_documents d WHERE d.claim_id = c.id) AS document_count
       FROM claims c
       JOIN policies p ON p.id = c.policy_id
       JOIN products pr ON pr.id = p.product_id
       JOIN users u ON u.id = c.policyholder_id
       LEFT JOIN users off ON off.id = c.assigned_officer_id
       WHERE ($1::boolean = FALSE OR c.policyholder_id = $2)
         AND ($3::text IS NULL OR c.status = $3)
       ORDER BY c.created_at DESC
       LIMIT 100`,
      [isPolicyholder, req.user!.id, status]
    );
    res.json({ data: result.rows, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const cRes = await query(
      `SELECT c.*, p.policy_number, p.status AS policy_status, p.effective_date, p.expiration_date,
              p.coverage_limit, p.deductible, p.exclusions, pr.name AS product_name,
              pr.line_of_business, pr.required_claim_docs,
              u.full_name AS policyholder_name, u.email AS policyholder_email,
              off.full_name AS assigned_officer_name
       FROM claims c
       JOIN policies p ON p.id = c.policy_id
       JOIN products pr ON pr.id = p.product_id
       JOIN users u ON u.id = c.policyholder_id
       LEFT JOIN users off ON off.id = c.assigned_officer_id
       WHERE c.id = $1`,
      [req.params.id]
    );
    const claim = cRes.rows[0];
    if (!claim) throw new AppError(404, 'CLAIM_NOT_FOUND', 'Claim not found');
    if (req.user!.role === 'POLICYHOLDER' && claim.policyholder_id !== req.user!.id) {
      throw new AppError(403, 'FORBIDDEN_CLAIM_ACCESS', 'You are not authorized to view this claim');
    }

    const [docs, assessments, appeals, settlements] = await Promise.all([
      query(`SELECT * FROM claim_documents WHERE claim_id = $1 ORDER BY created_at DESC`, [claim.id]),
      query(
        `SELECT a.*, u.full_name AS assessor_name FROM claim_assessments a
         JOIN users u ON u.id = a.assessor_id WHERE a.claim_id = $1 ORDER BY a.created_at DESC`,
        [claim.id]
      ),
      query(
        `SELECT ap.*, u.full_name AS submitted_by_name, rv.full_name AS reviewer_name
         FROM claim_appeals ap
         JOIN users u ON u.id = ap.submitted_by
         LEFT JOIN users rv ON rv.id = ap.reviewer_id
         WHERE ap.claim_id = $1 ORDER BY ap.created_at DESC`,
        [claim.id]
      ),
      query(`SELECT * FROM settlements WHERE claim_id = $1 ORDER BY created_at DESC`, [claim.id]),
    ]);

    res.json({
      data: {
        ...claim,
        documents: docs.rows,
        assessments: assessments.rows,
        appeals: appeals.rows,
        settlements: settlements.rows,
      },
      meta: { requestId: req.requestId },
    });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/',
  authenticate,
  requireRoles('POLICYHOLDER', 'AGENT', 'ADMIN'),
  idempotentMutation('POST:/claims'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = createClaimSchema.parse(req.body);
      const polRes = await query(
        `SELECT p.*, pr.required_claim_docs, u.email AS holder_email, u.phone AS holder_phone
         FROM policies p
         JOIN products pr ON pr.id = p.product_id
         JOIN users u ON u.id = p.policyholder_id
         WHERE p.id = $1`,
        [body.policyId]
      );
      const policy = polRes.rows[0];
      if (!policy) throw new AppError(404, 'POLICY_NOT_FOUND', 'Policy not found');
      if (req.user!.role === 'POLICYHOLDER' && policy.policyholder_id !== req.user!.id) {
        throw new AppError(403, 'FORBIDDEN', 'You can only file claims against your own policies');
      }

      const paidRes = await query<{ total_paid: string }>(
        `SELECT COALESCE(SUM(s.amount), 0)::text AS total_paid
         FROM settlements s
         JOIN claims c ON c.id = s.claim_id
         WHERE c.policy_id = $1 AND s.status = 'SETTLED'`,
        [policy.id]
      );

      const eligibility = await callRatingEngine<EligibilityResponse>(
        '/api/v1/engine/eligibility',
        {
          policy_status: policy.status,
          effective_date: new Date(policy.effective_date).toISOString().slice(0, 10),
          expiration_date: new Date(policy.expiration_date).toISOString().slice(0, 10),
          waiting_period_days: policy.waiting_period_days,
          coverage_limit: String(policy.coverage_limit),
          deductible: String(policy.deductible),
          prior_paid_total: paidRes.rows[0]?.total_paid ?? '0.00',
          exclusions: policy.exclusions ?? [],
          required_documents: policy.required_claim_docs ?? [],
          uploaded_documents: [],
          incident_date: body.incidentDate,
          incident_category: body.incidentCategory.toUpperCase(),
          claimed_amount: body.claimedAmount.toFixed(2),
          rule_version: policy.rule_version,
        },
        req.requestId
      );

      const dedupFingerprint = crypto
        .createHash('sha256')
        .update(`${policy.id}|${body.incidentDate}|${body.incidentCategory.trim().toUpperCase()}`)
        .digest('hex');

      const claimNumber = `CLM-2026-${String(Math.floor(10000 + Math.random() * 90000))}`;
      const initialStatus: ClaimStatus = eligibility.completeness_passed ? 'SUBMITTED' : 'INCOMPLETE';

      const created = await withTransaction(async (client) => {
        const ins = await client.query(
          `INSERT INTO claims (
             claim_number, policy_id, policyholder_id, status, incident_date,
             incident_category, incident_location, description, claimed_amount,
             deductible_applied, completeness_passed, missing_requirements,
             eligibility_snapshot, dedup_fingerprint
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13::jsonb,$14)
           RETURNING *`,
          [
            claimNumber,
            policy.id,
            policy.policyholder_id,
            initialStatus,
            body.incidentDate,
            body.incidentCategory.trim().toUpperCase(),
            body.incidentLocation,
            body.description,
            body.claimedAmount.toFixed(2),
            eligibility.deductible_applied,
            eligibility.completeness_passed,
            JSON.stringify(eligibility.missing_documents),
            JSON.stringify(eligibility),
            dedupFingerprint,
          ]
        );
        const claim = ins.rows[0];
        await writeAuditLog(client, {
          correlationId: req.requestId,
          actorId: req.user!.id,
          actorRole: req.user!.role,
          action: 'CLAIM_SUBMITTED',
          entityType: 'CLAIM',
          entityId: claim.id,
          afterState: {
            claimNumber,
            status: initialStatus,
            eligible: eligibility.eligible,
            missingDocuments: eligibility.missing_documents,
          },
          ipAddress: req.ip,
        });
        return claim;
      });

      metrics.claimsSubmittedTotal += 1;
      await enqueueWorkflowJob(
        'send-notification',
        {
          email: policy.holder_email,
          phone: policy.holder_phone,
          template: 'CLAIM_RECEIVED',
          subject: `InsureCore Claim ${claimNumber} Received`,
          message: `Your claim ${claimNumber} has been recorded with status ${initialStatus}.`,
          correlationId: req.requestId,
        },
        `claim-created-${created.id}`
      );

      res.status(201).json({ data: created, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/:id/documents',
  authenticate,
  upload.single('file'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const docType = z
        .enum([
          'INCIDENT_REPORT',
          'POLICE_REPORT',
          'REPAIR_ESTIMATE',
          'MEDICAL_BILL',
          'PHOTO_EVIDENCE',
          'FORENSIC_LOG',
          'ID_VERIFICATION',
          'OTHER',
        ])
        .parse((req.body as { documentType?: string })?.documentType ?? 'INCIDENT_REPORT');

      const file = req.file;
      if (!file) throw new AppError(400, 'FILE_REQUIRED', 'Evidence file upload is required');
      if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
        throw new AppError(
          415,
          'UNSUPPORTED_MEDIA_TYPE',
          `MIME type '${file.mimetype}' is not allowed for claim evidence`
        );
      }

      const cRes = await query(
        `SELECT c.*, pr.required_claim_docs
         FROM claims c
         JOIN policies p ON p.id = c.policy_id
         JOIN products pr ON pr.id = p.product_id
         WHERE c.id = $1`,
        [req.params.id]
      );
      const claim = cRes.rows[0];
      if (!claim) throw new AppError(404, 'CLAIM_NOT_FOUND', 'Claim not found');
      if (req.user!.role === 'POLICYHOLDER' && claim.policyholder_id !== req.user!.id) {
        metrics.documentForbiddenTotal += 1;
        await writeAuditLog(pool, {
          correlationId: req.requestId,
          actorId: req.user!.id,
          actorRole: req.user!.role,
          action: 'UNAUTHORIZED_DOCUMENT_UPLOAD_ATTEMPT',
          entityType: 'CLAIM',
          entityId: claim.id,
          ipAddress: req.ip,
        });
        throw new AppError(403, 'FORBIDDEN_DOCUMENT_UPLOAD', 'Not authorized to upload evidence to this claim');
      }

      const { storageKey, sha256Checksum } = await uploadEvidenceObject(
        claim.id,
        file.originalname,
        file.mimetype,
        file.buffer
      );

      const doc = await withTransaction(async (client) => {
        const ins = await client.query(
          `INSERT INTO claim_documents (
             claim_id, uploaded_by, document_type, file_name, mime_type,
             size_bytes, sha256_checksum, storage_key, scan_status
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'PENDING')
           RETURNING *`,
          [claim.id, req.user!.id, docType, file.originalname, file.mimetype, file.size, sha256Checksum, storageKey]
        );

        const allDocs = await client.query<{ document_type: string }>(
          `SELECT DISTINCT document_type FROM claim_documents WHERE claim_id = $1`,
          [claim.id]
        );
        const uploadedTypes = allDocs.rows.map((r) => r.document_type);
        const requiredDocs: string[] = Array.isArray(claim.required_claim_docs) ? claim.required_claim_docs : [];
        const missingDocs = requiredDocs.filter((d) => !uploadedTypes.includes(d));
        const complete = missingDocs.length === 0;
        const nextStatus = complete && claim.status === 'INCOMPLETE' ? 'SUBMITTED' : claim.status;

        await client.query(
          `UPDATE claims
           SET completeness_passed = $1, missing_requirements = $2::jsonb,
               status = $3, updated_at = NOW()
           WHERE id = $4`,
          [complete, JSON.stringify(missingDocs), nextStatus, claim.id]
        );

        await writeAuditLog(client, {
          correlationId: req.requestId,
          actorId: req.user!.id,
          actorRole: req.user!.role,
          action: 'CLAIM_DOCUMENT_UPLOADED',
          entityType: 'CLAIM_DOCUMENT',
          entityId: ins.rows[0].id,
          afterState: { claimId: claim.id, docType, sha256Checksum, completenessPassed: complete },
          ipAddress: req.ip,
        });
        return ins.rows[0];
      });

      await enqueueWorkflowJob('scan-document', { documentId: doc.id, claimId: claim.id }, `scan-${doc.id}`);
      res.status(201).json({ data: doc, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

router.get('/:id/documents/:docId/download', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const docRes = await query(
      `SELECT d.*, c.policyholder_id
       FROM claim_documents d
       JOIN claims c ON c.id = d.claim_id
       WHERE d.id = $1 AND d.claim_id = $2`,
      [req.params.docId, req.params.id]
    );
    const doc = docRes.rows[0];
    if (!doc) throw new AppError(404, 'DOCUMENT_NOT_FOUND', 'Evidence document not found');

    const privileged = ['CLAIMS_OFFICER', 'UNDERWRITER', 'FINANCE_OFFICER', 'ADMIN'].includes(req.user!.role);
    if (!privileged && doc.policyholder_id !== req.user!.id) {
      metrics.documentForbiddenTotal += 1;
      await writeAuditLog(pool, {
        correlationId: req.requestId,
        actorId: req.user!.id,
        actorRole: req.user!.role,
        action: 'UNAUTHORIZED_DOCUMENT_ACCESS_BLOCKED',
        entityType: 'CLAIM_DOCUMENT',
        entityId: doc.id,
        ipAddress: req.ip,
      });
      throw new AppError(403, 'FORBIDDEN_DOCUMENT_ACCESS', 'You are not authorized to access this document');
    }

    const signed = await createSignedDownloadUrl(doc.storage_key, doc.file_name);
    await writeAuditLog(pool, {
      correlationId: req.requestId,
      actorId: req.user!.id,
      actorRole: req.user!.role,
      action: 'DOCUMENT_SIGNED_URL_ISSUED',
      entityType: 'CLAIM_DOCUMENT',
      entityId: doc.id,
      afterState: { expiresInSeconds: signed.expiresInSeconds },
      ipAddress: req.ip,
    });

    res.json({
      data: {
        documentId: doc.id,
        fileName: doc.file_name,
        sha256Checksum: doc.sha256_checksum,
        downloadUrl: signed.url,
        expiresInSeconds: signed.expiresInSeconds,
      },
      meta: { requestId: req.requestId },
    });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/:id/assign',
  authenticate,
  requireRoles('CLAIMS_OFFICER', 'ADMIN'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const officerId =
        typeof (req.body as { officerId?: string })?.officerId === 'string'
          ? (req.body as { officerId: string }).officerId
          : req.user!.id;

      const updated = await withTransaction(async (client) => {
        const cRes = await client.query(`SELECT * FROM claims WHERE id = $1 FOR UPDATE`, [req.params.id]);
        const claim = cRes.rows[0];
        if (!claim) throw new AppError(404, 'CLAIM_NOT_FOUND', 'Claim not found');

        const nextStatus: ClaimStatus =
          claim.status === 'SUBMITTED' || claim.status === 'INCOMPLETE' ? 'UNDER_REVIEW' : claim.status;

        const upd = await client.query(
          `UPDATE claims SET assigned_officer_id = $1, status = $2, version = version + 1, updated_at = NOW()
           WHERE id = $3 RETURNING *`,
          [officerId, nextStatus, claim.id]
        );
        await writeAuditLog(client, {
          correlationId: req.requestId,
          actorId: req.user!.id,
          actorRole: req.user!.role,
          action: 'CLAIM_ASSIGNED',
          entityType: 'CLAIM',
          entityId: claim.id,
          beforeState: { status: claim.status, assignedOfficerId: claim.assigned_officer_id },
          afterState: { status: nextStatus, assignedOfficerId: officerId },
          ipAddress: req.ip,
        });
        return upd.rows[0];
      });
      res.json({ data: updated, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

const assessSchema = z.object({
  decision: z.enum(['APPROVE', 'REJECT', 'REQUEST_EVIDENCE']),
  approvedAmount: z.number().nonnegative().optional(),
  rationale: z.string().min(8).max(1500),
  expectedVersion: z.number().int().positive().optional(),
});

router.post(
  '/:id/assess',
  authenticate,
  requireRoles('CLAIMS_OFFICER', 'ADMIN'),
  idempotentMutation('POST:/claims/assess'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = assessSchema.parse(req.body);
      const updated = await withTransaction(async (client) => {
        const cRes = await client.query(
          `SELECT c.*, p.status AS policy_status, p.effective_date, p.expiration_date,
                  p.waiting_period_days, p.coverage_limit, p.deductible, p.exclusions,
                  p.rule_version, pr.required_claim_docs
           FROM claims c
           JOIN policies p ON p.id = c.policy_id
           JOIN products pr ON pr.id = p.product_id
           WHERE c.id = $1 FOR UPDATE OF c`,
          [req.params.id]
        );
        const claim = cRes.rows[0];
        if (!claim) throw new AppError(404, 'CLAIM_NOT_FOUND', 'Claim not found');

        if (body.expectedVersion !== undefined && claim.version !== body.expectedVersion) {
          throw new AppError(
            409,
            'CONCURRENT_MODIFICATION',
            `Claim version mismatch (expected ${body.expectedVersion}, actual ${claim.version})`
          );
        }

        const currentStatus = claim.status as ClaimStatus;
        if (['APPROVED', 'APPEAL_APPROVED', 'SETTLED', 'CLOSED'].includes(currentStatus)) {
          throw new AppError(
            409,
            'CLAIM_ALREADY_APPROVED_OR_SETTLED',
            `Claim is already in state '${currentStatus}' and cannot be approved twice`
          );
        }

        const targetStatus: ClaimStatus =
          body.decision === 'APPROVE'
            ? 'APPROVED'
            : body.decision === 'REJECT'
            ? 'REJECTED'
            : 'INCOMPLETE';

        if (!canTransitionClaim(currentStatus, targetStatus)) {
          throw new AppError(
            409,
            'INVALID_STATE_TRANSITION',
            `Cannot transition claim from '${currentStatus}' to '${targetStatus}'`
          );
        }

        const docsRes = await client.query<{ document_type: string }>(
          `SELECT DISTINCT document_type FROM claim_documents WHERE claim_id = $1 AND scan_status <> 'QUARANTINED'`,
          [claim.id]
        );
        const uploadedDocs = docsRes.rows.map((r) => r.document_type);

        const paidRes = await client.query<{ total_paid: string }>(
          `SELECT COALESCE(SUM(s.amount), 0)::text AS total_paid
           FROM settlements s JOIN claims cl ON cl.id = s.claim_id
           WHERE cl.policy_id = $1 AND s.status = 'SETTLED'`,
          [claim.policy_id]
        );

        const eligibility = await callRatingEngine<EligibilityResponse>(
          '/api/v1/engine/eligibility',
          {
            policy_status: claim.policy_status,
            effective_date: new Date(claim.effective_date).toISOString().slice(0, 10),
            expiration_date: new Date(claim.expiration_date).toISOString().slice(0, 10),
            waiting_period_days: claim.waiting_period_days,
            coverage_limit: String(claim.coverage_limit),
            deductible: String(claim.deductible),
            prior_paid_total: paidRes.rows[0]?.total_paid ?? '0.00',
            exclusions: claim.exclusions ?? [],
            required_documents: claim.required_claim_docs ?? [],
            uploaded_documents: uploadedDocs,
            incident_date: new Date(claim.incident_date).toISOString().slice(0, 10),
            incident_category: claim.incident_category,
            claimed_amount: String(claim.claimed_amount),
            rule_version: claim.rule_version,
          },
          req.requestId
        );

        if (body.decision === 'APPROVE') {
          if (!eligibility.completeness_passed) {
            throw new AppError(
              422,
              'MISSING_REQUIRED_EVIDENCE',
              `Cannot approve claim: missing required evidence (${eligibility.missing_documents.join(', ')})`,
              { missingDocuments: eligibility.missing_documents }
            );
          }
          if (!eligibility.eligible) {
            throw new AppError(
              422,
              'POLICY_ELIGIBILITY_FAILED',
              `Cannot approve claim: ${eligibility.reasons.join('; ')}`,
              { reasons: eligibility.reasons }
            );
          }
          const finalAmount = body.approvedAmount ?? Number(eligibility.recommended_payable_amount);
          if (finalAmount > Number(eligibility.recommended_payable_amount)) {
            throw new AppError(
              422,
              'AMOUNT_EXCEEDS_PAYABLE_CAP',
              `Approved amount (${finalAmount}) exceeds eligible payable cap (${eligibility.recommended_payable_amount})`
            );
          }
        }

        const approvedAmount =
          body.decision === 'APPROVE'
            ? (body.approvedAmount ?? Number(eligibility.recommended_payable_amount)).toFixed(2)
            : body.decision === 'REJECT'
            ? '0.00'
            : null;

        await client.query(
          `INSERT INTO claim_assessments (claim_id, assessor_id, decision, recommended_amount, rationale, rule_checks)
           VALUES ($1,$2,$3,$4,$5,$6::jsonb)`,
          [claim.id, req.user!.id, body.decision, approvedAmount ?? '0.00', body.rationale, JSON.stringify(eligibility)]
        );

        const upd = await client.query(
          `UPDATE claims
           SET status = $1,
               approved_amount = COALESCE($2, approved_amount),
               completeness_passed = $3,
               missing_requirements = $4::jsonb,
               eligibility_snapshot = $5::jsonb,
               decided_at = CASE WHEN $1 IN ('APPROVED','REJECTED') THEN NOW() ELSE decided_at END,
               version = version + 1,
               updated_at = NOW()
           WHERE id = $6 RETURNING *`,
          [
            targetStatus,
            approvedAmount,
            eligibility.completeness_passed,
            JSON.stringify(eligibility.missing_documents),
            JSON.stringify(eligibility),
            claim.id,
          ]
        );

        await writeAuditLog(client, {
          correlationId: req.requestId,
          actorId: req.user!.id,
          actorRole: req.user!.role,
          action: `CLAIM_ASSESSED_${body.decision}`,
          entityType: 'CLAIM',
          entityId: claim.id,
          beforeState: { status: currentStatus, version: claim.version },
          afterState: { status: targetStatus, approvedAmount, rationale: body.rationale, version: claim.version + 1 },
          ipAddress: req.ip,
        });

        return upd.rows[0];
      });

      res.json({ data: updated, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/:id/appeals',
  authenticate,
  requireRoles('POLICYHOLDER', 'AGENT', 'ADMIN'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { reason } = z.object({ reason: z.string().min(15).max(1500) }).parse(req.body);
      const appeal = await withTransaction(async (client) => {
        const cRes = await client.query(`SELECT * FROM claims WHERE id = $1 FOR UPDATE`, [req.params.id]);
        const claim = cRes.rows[0];
        if (!claim) throw new AppError(404, 'CLAIM_NOT_FOUND', 'Claim not found');
        if (req.user!.role === 'POLICYHOLDER' && claim.policyholder_id !== req.user!.id) {
          throw new AppError(403, 'FORBIDDEN', 'Cannot appeal another policyholder claim');
        }
        if (claim.status !== 'REJECTED') {
          throw new AppError(409, 'CLAIM_NOT_APPEALABLE', 'Only REJECTED claims can be appealed');
        }

        const ins = await client.query(
          `INSERT INTO claim_appeals (claim_id, submitted_by, reason, status)
           VALUES ($1,$2,$3,'PENDING') RETURNING *`,
          [claim.id, req.user!.id, reason]
        );
        await client.query(
          `UPDATE claims SET status = 'APPEALED', version = version + 1, updated_at = NOW() WHERE id = $1`,
          [claim.id]
        );
        await writeAuditLog(client, {
          correlationId: req.requestId,
          actorId: req.user!.id,
          actorRole: req.user!.role,
          action: 'CLAIM_APPEAL_SUBMITTED',
          entityType: 'CLAIM_APPEAL',
          entityId: ins.rows[0].id,
          afterState: { claimId: claim.id, reason },
          ipAddress: req.ip,
        });
        return ins.rows[0];
      });
      res.status(201).json({ data: appeal, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/:id/appeals/:appealId/decide',
  authenticate,
  requireRoles('CLAIMS_OFFICER', 'UNDERWRITER', 'ADMIN'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = z
        .object({
          decision: z.enum(['APPROVE', 'REJECT']),
          approvedAmount: z.number().nonnegative().optional(),
          rationale: z.string().min(8).max(1500),
        })
        .parse(req.body);

      const result = await withTransaction(async (client) => {
        const aRes = await client.query(
          `SELECT * FROM claim_appeals WHERE id = $1 AND claim_id = $2 FOR UPDATE`,
          [req.params.appealId, req.params.id]
        );
        const appeal = aRes.rows[0];
        if (!appeal) throw new AppError(404, 'APPEAL_NOT_FOUND', 'Appeal not found');
        if (appeal.status !== 'PENDING') {
          throw new AppError(409, 'APPEAL_ALREADY_DECIDED', 'Appeal has already been decided');
        }

        const appealStatus = body.decision === 'APPROVE' ? 'APPROVED' : 'REJECTED';
        const claimStatus = body.decision === 'APPROVE' ? 'APPEAL_APPROVED' : 'APPEAL_REJECTED';

        const updAppeal = await client.query(
          `UPDATE claim_appeals
           SET status = $1, reviewer_id = $2, decision_rationale = $3, reviewed_at = NOW()
           WHERE id = $4 RETURNING *`,
          [appealStatus, req.user!.id, body.rationale, appeal.id]
        );
        await client.query(
          `UPDATE claims
           SET status = $1, approved_amount = COALESCE($2, approved_amount), version = version + 1, updated_at = NOW()
           WHERE id = $3`,
          [claimStatus, body.approvedAmount !== undefined ? body.approvedAmount.toFixed(2) : null, req.params.id]
        );
        await writeAuditLog(client, {
          correlationId: req.requestId,
          actorId: req.user!.id,
          actorRole: req.user!.role,
          action: `CLAIM_APPEAL_${appealStatus}`,
          entityType: 'CLAIM_APPEAL',
          entityId: appeal.id,
          afterState: { claimStatus, rationale: body.rationale },
          ipAddress: req.ip,
        });
        return updAppeal.rows[0];
      });
      res.json({ data: result, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
