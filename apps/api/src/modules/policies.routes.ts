import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { query, withTransaction, writeAuditLog } from '../db/pool';
import { AppError } from '../lib/errors';
import { authenticate, requireRoles } from '../middleware/auth';
import { callRatingEngine } from '../integrations/analyticsClient';

const router = Router();

router.get('/', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const isPolicyholder = req.user!.role === 'POLICYHOLDER';
    const status = typeof req.query.status === 'string' ? req.query.status.toUpperCase() : null;
    const result = await query(
      `SELECT p.*, pr.code AS product_code, pr.name AS product_name, pr.line_of_business,
              pr.required_claim_docs, u.full_name AS policyholder_name, u.email AS policyholder_email
       FROM policies p
       JOIN products pr ON pr.id = p.product_id
       JOIN users u ON u.id = p.policyholder_id
       WHERE ($1::boolean = FALSE OR p.policyholder_id = $2)
         AND ($3::text IS NULL OR p.status = $3)
       ORDER BY p.created_at DESC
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
    const polRes = await query(
      `SELECT p.*, pr.code AS product_code, pr.name AS product_name, pr.line_of_business,
              pr.required_claim_docs, u.full_name AS policyholder_name
       FROM policies p
       JOIN products pr ON pr.id = p.product_id
       JOIN users u ON u.id = p.policyholder_id
       WHERE p.id = $1`,
      [req.params.id]
    );
    const policy = polRes.rows[0];
    if (!policy) throw new AppError(404, 'POLICY_NOT_FOUND', 'Policy not found');
    if (req.user!.role === 'POLICYHOLDER' && policy.policyholder_id !== req.user!.id) {
      throw new AppError(403, 'FORBIDDEN_POLICY_ACCESS', 'Not authorized to view this policy');
    }

    const [parties, endorsements, renewals] = await Promise.all([
      query(`SELECT * FROM insured_parties WHERE policy_id = $1 ORDER BY is_primary DESC`, [policy.id]),
      query(`SELECT * FROM policy_endorsements WHERE policy_id = $1 ORDER BY created_at DESC`, [policy.id]),
      query(`SELECT * FROM policy_renewals WHERE original_policy_id = $1 ORDER BY created_at DESC`, [policy.id]),
    ]);

    res.json({
      data: {
        ...policy,
        insuredParties: parties.rows,
        endorsements: endorsements.rows,
        renewals: renewals.rows,
      },
      meta: { requestId: req.requestId },
    });
  } catch (err) {
    next(err);
  }
});

const endorsementSchema = z.object({
  endorsementType: z.enum(['COVERAGE_CHANGE', 'DEDUCTIBLE_CHANGE', 'ADD_INSURED', 'ASSET_UPDATE']),
  effectiveDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  newCoverageLimit: z.number().positive().optional(),
  newDeductible: z.number().nonnegative().optional(),
  additionalInsuredName: z.string().min(2).max(160).optional(),
  additionalInsuredRelationship: z.string().min(2).max(64).optional(),
  assetNotes: z.string().max(500).optional(),
  rationale: z.string().min(5).max(500),
});

router.post(
  '/:id/endorsements',
  authenticate,
  requireRoles('POLICYHOLDER', 'AGENT', 'UNDERWRITER', 'ADMIN'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = endorsementSchema.parse(req.body);
      const polRes = await query(
        `SELECT p.*, pr.line_of_business, pr.base_annual_rate
         FROM policies p JOIN products pr ON pr.id = p.product_id
         WHERE p.id = $1`,
        [req.params.id]
      );
      const policy = polRes.rows[0];
      if (!policy) throw new AppError(404, 'POLICY_NOT_FOUND', 'Policy not found');
      if (req.user!.role === 'POLICYHOLDER' && policy.policyholder_id !== req.user!.id) {
        throw new AppError(403, 'FORBIDDEN', 'Cannot endorse another policyholder policy');
      }
      if (policy.status !== 'ACTIVE') {
        throw new AppError(409, 'POLICY_NOT_ACTIVE', 'Only ACTIVE policies can be endorsed');
      }

      let proratedDelta = '0.00';
      if (body.newCoverageLimit !== undefined || body.newDeductible !== undefined) {
        const nextLimit = body.newCoverageLimit ?? Number(policy.coverage_limit);
        const nextDed = body.newDeductible ?? Number(policy.deductible);
        const quoteCalc = await callRatingEngine<{ total_premium: string }>(
          '/api/v1/engine/quote',
          {
            line_of_business: policy.line_of_business,
            coverage_limit: nextLimit.toFixed(2),
            deductible: nextDed.toFixed(2),
            risk_tier: 'STANDARD',
            territory_code: 'US-NE',
            effective_date: new Date(policy.effective_date).toISOString().slice(0, 10),
            expiration_date: new Date(policy.expiration_date).toISOString().slice(0, 10),
            rule_version: policy.rule_version,
            custom_base_rate: policy.base_annual_rate,
          },
          req.requestId
        );
        const proration = await callRatingEngine<{ prorated_premium_delta: string }>(
          '/api/v1/engine/prorate',
          {
            current_annual_premium: String(policy.annual_premium),
            new_annual_premium: quoteCalc.total_premium,
            policy_effective_date: new Date(policy.effective_date).toISOString().slice(0, 10),
            policy_expiration_date: new Date(policy.expiration_date).toISOString().slice(0, 10),
            endorsement_effective_date: body.effectiveDate,
          },
          req.requestId
        );
        proratedDelta = proration.prorated_premium_delta;
      }

      const endNumber = `END-2026-${String(Math.floor(10000 + Math.random() * 90000))}`;
      const created = await withTransaction(async (client) => {
        const ins = await client.query(
          `INSERT INTO policy_endorsements (
             endorsement_number, policy_id, requested_by, endorsement_type,
             effective_date, requested_changes, prorated_premium_delta, status, rationale
           ) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,'REQUESTED',$8)
           RETURNING *`,
          [
            endNumber,
            policy.id,
            req.user!.id,
            body.endorsementType,
            body.effectiveDate,
            JSON.stringify(body),
            proratedDelta,
            body.rationale,
          ]
        );
        await writeAuditLog(client, {
          correlationId: req.requestId,
          actorId: req.user!.id,
          actorRole: req.user!.role,
          action: 'ENDORSEMENT_REQUESTED',
          entityType: 'POLICY_ENDORSEMENT',
          entityId: ins.rows[0].id,
          afterState: { endorsementNumber: endNumber, proratedDelta },
          ipAddress: req.ip,
        });
        return ins.rows[0];
      });

      res.status(201).json({ data: created, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/:id/endorsements/:endorsementId/decide',
  authenticate,
  requireRoles('UNDERWRITER', 'AGENT', 'ADMIN'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { decision } = z.object({ decision: z.enum(['APPROVE', 'REJECT']) }).parse(req.body);
      const updated = await withTransaction(async (client) => {
        const eRes = await client.query(
          `SELECT * FROM policy_endorsements WHERE id = $1 AND policy_id = $2 FOR UPDATE`,
          [req.params.endorsementId, req.params.id]
        );
        const end = eRes.rows[0];
        if (!end) throw new AppError(404, 'ENDORSEMENT_NOT_FOUND', 'Endorsement not found');
        if (end.status !== 'REQUESTED') {
          throw new AppError(409, 'ENDORSEMENT_ALREADY_DECIDED', `Endorsement is already ${end.status}`);
        }

        if (decision === 'APPROVE') {
          const changes = end.requested_changes as {
            newCoverageLimit?: number;
            newDeductible?: number;
            additionalInsuredName?: string;
            additionalInsuredRelationship?: string;
          };
          await client.query(
            `UPDATE policies
             SET coverage_limit = COALESCE($1, coverage_limit),
                 deductible = COALESCE($2, deductible),
                 annual_premium = GREATEST(1.00, annual_premium + $3),
                 version = version + 1,
                 updated_at = NOW()
             WHERE id = $4`,
            [
              changes.newCoverageLimit ?? null,
              changes.newDeductible ?? null,
              end.prorated_premium_delta,
              req.params.id,
            ]
          );
          if (changes.additionalInsuredName) {
            await client.query(
              `INSERT INTO insured_parties (policy_id, full_name, relationship, is_primary)
               VALUES ($1, $2, $3, FALSE)`,
              [req.params.id, changes.additionalInsuredName, changes.additionalInsuredRelationship ?? 'ADDITIONAL']
            );
          }
        }

        const nextStatus = decision === 'APPROVE' ? 'APPLIED' : 'REJECTED';
        const upd = await client.query(
          `UPDATE policy_endorsements SET status = $1, approved_by = $2, updated_at = NOW()
           WHERE id = $3 RETURNING *`,
          [nextStatus, req.user!.id, end.id]
        );
        await writeAuditLog(client, {
          correlationId: req.requestId,
          actorId: req.user!.id,
          actorRole: req.user!.role,
          action: decision === 'APPROVE' ? 'ENDORSEMENT_APPLIED' : 'ENDORSEMENT_REJECTED',
          entityType: 'POLICY_ENDORSEMENT',
          entityId: end.id,
          afterState: { status: nextStatus },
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
  '/:id/renewals',
  authenticate,
  requireRoles('AGENT', 'UNDERWRITER', 'ADMIN'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const polRes = await query(
        `SELECT p.*, pr.line_of_business, pr.base_annual_rate, pr.active_rule_version
         FROM policies p JOIN products pr ON pr.id = p.product_id
         WHERE p.id = $1`,
        [req.params.id]
      );
      const policy = polRes.rows[0];
      if (!policy) throw new AppError(404, 'POLICY_NOT_FOUND', 'Policy not found');

      const oldExp = new Date(policy.expiration_date);
      const nextEff = new Date(oldExp.getTime() + 86_400_000);
      const nextExp = new Date(nextEff.getTime());
      nextExp.setFullYear(nextExp.getFullYear() + 1);

      const effStr = nextEff.toISOString().slice(0, 10);
      const expStr = nextExp.toISOString().slice(0, 10);

      const calc = await callRatingEngine<{ total_premium: string; rule_version: string }>(
        '/api/v1/engine/quote',
        {
          line_of_business: policy.line_of_business,
          coverage_limit: String(policy.coverage_limit),
          deductible: String(policy.deductible),
          risk_tier: 'STANDARD',
          territory_code: 'US-NE',
          effective_date: effStr,
          expiration_date: expStr,
          rule_version: policy.active_rule_version,
          custom_base_rate: policy.base_annual_rate,
        },
        req.requestId
      );

      const created = await withTransaction(async (client) => {
        const ins = await client.query(
          `INSERT INTO policy_renewals (
             original_policy_id, initiated_by, proposed_effective_date,
             proposed_expiration_date, proposed_annual_premium, rule_version, status
           ) VALUES ($1,$2,$3,$4,$5,$6,'OFFERED') RETURNING *`,
          [policy.id, req.user!.id, effStr, expStr, calc.total_premium, calc.rule_version]
        );
        await writeAuditLog(client, {
          correlationId: req.requestId,
          actorId: req.user!.id,
          actorRole: req.user!.role,
          action: 'POLICY_RENEWAL_OFFERED',
          entityType: 'POLICY_RENEWAL',
          entityId: ins.rows[0].id,
          afterState: { proposedPremium: calc.total_premium, effectiveDate: effStr },
          ipAddress: req.ip,
        });
        return ins.rows[0];
      });

      res.status(201).json({ data: created, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/:id/renewals/:renewalId/accept',
  authenticate,
  requireRoles('POLICYHOLDER', 'AGENT', 'ADMIN'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const renewed = await withTransaction(async (client) => {
        const renRes = await client.query(
          `SELECT * FROM policy_renewals WHERE id = $1 AND original_policy_id = $2 FOR UPDATE`,
          [req.params.renewalId, req.params.id]
        );
        const ren = renRes.rows[0];
        if (!ren) throw new AppError(404, 'RENEWAL_NOT_FOUND', 'Renewal offer not found');
        if (ren.status !== 'OFFERED') {
          throw new AppError(409, 'RENEWAL_NOT_OPEN', `Renewal offer is already ${ren.status}`);
        }

        const polRes = await client.query(`SELECT * FROM policies WHERE id = $1 FOR UPDATE`, [req.params.id]);
        const oldPol = polRes.rows[0];
        if (req.user!.role === 'POLICYHOLDER' && oldPol.policyholder_id !== req.user!.id) {
          throw new AppError(403, 'FORBIDDEN', 'Cannot accept renewal for another policyholder');
        }

        const newPolicyNumber = `POL-2027-${String(Math.floor(10000 + Math.random() * 90000))}`;
        const newPolRes = await client.query(
          `INSERT INTO policies (
             policy_number, product_id, policyholder_id, agent_id, status,
             effective_date, expiration_date, coverage_limit, deductible,
             annual_premium, waiting_period_days, exclusions, rule_version, insured_asset_metadata
           ) VALUES ($1,$2,$3,$4,'ACTIVE',$5,$6,$7,$8,$9,$10,$11::jsonb,$12,$13::jsonb)
           RETURNING *`,
          [
            newPolicyNumber,
            oldPol.product_id,
            oldPol.policyholder_id,
            oldPol.agent_id,
            ren.proposed_effective_date,
            ren.proposed_expiration_date,
            oldPol.coverage_limit,
            oldPol.deductible,
            ren.proposed_annual_premium,
            oldPol.waiting_period_days,
            JSON.stringify(oldPol.exclusions),
            ren.rule_version,
            JSON.stringify(oldPol.insured_asset_metadata),
          ]
        );

        await client.query(`UPDATE policies SET status = 'RENEWED', updated_at = NOW() WHERE id = $1`, [oldPol.id]);
        await client.query(
          `UPDATE policy_renewals SET status = 'ACCEPTED', renewed_policy_id = $1, updated_at = NOW() WHERE id = $2`,
          [newPolRes.rows[0].id, ren.id]
        );
        await writeAuditLog(client, {
          correlationId: req.requestId,
          actorId: req.user!.id,
          actorRole: req.user!.role,
          action: 'POLICY_RENEWED',
          entityType: 'POLICY',
          entityId: newPolRes.rows[0].id,
          beforeState: { originalPolicyId: oldPol.id },
          afterState: { newPolicyNumber, annualPremium: ren.proposed_annual_premium },
          ipAddress: req.ip,
        });
        return newPolRes.rows[0];
      });
      res.status(201).json({ data: renewed, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
