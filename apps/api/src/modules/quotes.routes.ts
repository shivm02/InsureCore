import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { query, withTransaction, writeAuditLog } from '../db/pool';
import { AppError } from '../lib/errors';
import { authenticate, requireRoles } from '../middleware/auth';
import { idempotentMutation } from '../middleware/idempotency';
import { callRatingEngine } from '../integrations/analyticsClient';
import { env } from '../config/env';

const router = Router();

const createQuoteSchema = z.object({
  productId: z.string().uuid(),
  policyholderId: z.string().uuid().optional(),
  coverageLimit: z.number().positive(),
  deductible: z.number().nonnegative(),
  riskTier: z.enum(['PREFERRED', 'STANDARD', 'SUBSTANDARD', 'HIGH_RISK']).default('STANDARD'),
  territoryCode: z.string().min(2).max(16).default('US-NE'),
  effectiveDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  expirationDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  priorClaimsCount: z.number().int().min(0).max(20).default(0),
  ruleVersion: z.string().optional(),
  insuredAssetMetadata: z.record(z.unknown()).default({}),
});

interface RatingBreakdownResponse {
  rule_version: string;
  total_premium: string;
  requires_underwriting_referral: boolean;
  referral_reasons: string[];
  [key: string]: unknown;
}

router.get('/', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const status = typeof req.query.status === 'string' ? req.query.status.toUpperCase() : null;
    const isPolicyholder = req.user!.role === 'POLICYHOLDER';
    const result = await query(
      `SELECT q.*, pr.code AS product_code, pr.name AS product_name, pr.line_of_business,
              u.full_name AS policyholder_name, u.email AS policyholder_email
       FROM quotes q
       JOIN products pr ON pr.id = q.product_id
       JOIN users u ON u.id = q.policyholder_id
       WHERE ($1::boolean = FALSE OR q.policyholder_id = $2)
         AND ($3::text IS NULL OR q.status = $3)
       ORDER BY q.created_at DESC
       LIMIT 100`,
      [isPolicyholder, req.user!.id, status]
    );
    res.json({ data: result.rows, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/',
  authenticate,
  requireRoles('POLICYHOLDER', 'AGENT', 'UNDERWRITER', 'ADMIN'),
  idempotentMutation('POST:/quotes'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = createQuoteSchema.parse(req.body);
      const productRes = await query<{
        id: string;
        line_of_business: string;
        base_annual_rate: string;
        min_coverage_limit: string;
        max_coverage_limit: string;
        min_deductible: string;
        active_rule_version: string;
      }>(`SELECT * FROM products WHERE id = $1 AND is_active = TRUE`, [body.productId]);

      const product = productRes.rows[0];
      if (!product) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Selected product does not exist');

      if (
        body.coverageLimit < Number(product.min_coverage_limit) ||
        body.coverageLimit > Number(product.max_coverage_limit)
      ) {
        throw new AppError(
          422,
          'COVERAGE_OUT_OF_RANGE',
          `Coverage limit must be between ${product.min_coverage_limit} and ${product.max_coverage_limit}`
        );
      }
      if (body.deductible < Number(product.min_deductible)) {
        throw new AppError(
          422,
          'DEDUCTIBLE_TOO_LOW',
          `Minimum deductible for this product is ${product.min_deductible}`
        );
      }

      const policyholderId =
        req.user!.role === 'POLICYHOLDER'
          ? req.user!.id
          : body.policyholderId ?? '22222222-2222-4222-8222-222222222201';
      const agentId = req.user!.role === 'AGENT' ? req.user!.id : null;
      const ruleVersion = body.ruleVersion ?? product.active_rule_version ?? env.defaultRuleVersion;

      const breakdown = await callRatingEngine<RatingBreakdownResponse>(
        '/api/v1/engine/quote',
        {
          line_of_business: product.line_of_business,
          coverage_limit: body.coverageLimit.toFixed(2),
          deductible: body.deductible.toFixed(2),
          risk_tier: body.riskTier,
          territory_code: body.territoryCode,
          effective_date: body.effectiveDate,
          expiration_date: body.expirationDate,
          rule_version: ruleVersion,
          prior_claims_count: body.priorClaimsCount,
          custom_base_rate: product.base_annual_rate,
        },
        req.requestId
      );

      const quoteStatus = breakdown.requires_underwriting_referral ? 'REFERRED_UNDERWRITING' : 'QUOTED';
      const quoteNumber = `QTE-2026-${String(Math.floor(10000 + Math.random() * 90000))}`;

      const created = await withTransaction(async (client) => {
        const ins = await client.query(
          `INSERT INTO quotes (
             quote_number, product_id, policyholder_id, agent_id,
             coverage_limit, deductible, risk_tier, territory_code,
             effective_date, expiration_date, rule_version, calculated_annual_premium,
             rating_breakdown, status, insured_asset_metadata
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14,$15::jsonb)
           RETURNING *`,
          [
            quoteNumber,
            product.id,
            policyholderId,
            agentId,
            body.coverageLimit.toFixed(2),
            body.deductible.toFixed(2),
            body.riskTier,
            body.territoryCode,
            body.effectiveDate,
            body.expirationDate,
            breakdown.rule_version,
            breakdown.total_premium,
            JSON.stringify(breakdown),
            quoteStatus,
            JSON.stringify(body.insuredAssetMetadata),
          ]
        );
        const quote = ins.rows[0];
        await writeAuditLog(client, {
          correlationId: req.requestId,
          actorId: req.user!.id,
          actorRole: req.user!.role,
          action: 'QUOTE_CREATED',
          entityType: 'QUOTE',
          entityId: quote.id,
          afterState: {
            quoteNumber,
            ruleVersion: breakdown.rule_version,
            premium: breakdown.total_premium,
            status: quoteStatus,
          },
          ipAddress: req.ip,
        });
        return quote;
      });

      res.status(201).json({ data: created, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

const underwriteSchema = z.object({
  decision: z.enum(['APPROVE', 'DECLINE']),
  notes: z.string().min(5).max(1000),
});

router.post(
  '/:id/underwrite',
  authenticate,
  requireRoles('UNDERWRITER', 'ADMIN'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { decision, notes } = underwriteSchema.parse(req.body);
      const updated = await withTransaction(async (client) => {
        const qRes = await client.query(`SELECT * FROM quotes WHERE id = $1 FOR UPDATE`, [req.params.id]);
        const quote = qRes.rows[0];
        if (!quote) throw new AppError(404, 'QUOTE_NOT_FOUND', 'Quote not found');
        if (!['REFERRED_UNDERWRITING', 'QUOTED'].includes(quote.status)) {
          throw new AppError(409, 'INVALID_QUOTE_STATE', `Quote in status '${quote.status}' cannot be underwritten`);
        }

        const nextStatus = decision === 'APPROVE' ? 'APPROVED' : 'DECLINED';
        const upd = await client.query(
          `UPDATE quotes SET status = $1, underwriter_id = $2, underwriting_notes = $3, updated_at = NOW()
           WHERE id = $4 RETURNING *`,
          [nextStatus, req.user!.id, notes, quote.id]
        );

        await writeAuditLog(client, {
          correlationId: req.requestId,
          actorId: req.user!.id,
          actorRole: req.user!.role,
          action: decision === 'APPROVE' ? 'QUOTE_UNDERWRITING_APPROVED' : 'QUOTE_UNDERWRITING_DECLINED',
          entityType: 'QUOTE',
          entityId: quote.id,
          beforeState: { status: quote.status },
          afterState: { status: nextStatus, notes },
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
  '/:id/bind',
  authenticate,
  requireRoles('POLICYHOLDER', 'AGENT', 'UNDERWRITER', 'ADMIN'),
  idempotentMutation('POST:/quotes/bind'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const policy = await withTransaction(async (client) => {
        const qRes = await client.query(
          `SELECT q.*, pr.waiting_period_days, pr.exclusions, u.full_name AS holder_name
           FROM quotes q
           JOIN products pr ON pr.id = q.product_id
           JOIN users u ON u.id = q.policyholder_id
           WHERE q.id = $1 FOR UPDATE OF q`,
          [req.params.id]
        );
        const quote = qRes.rows[0];
        if (!quote) throw new AppError(404, 'QUOTE_NOT_FOUND', 'Quote not found');

        if (req.user!.role === 'POLICYHOLDER' && quote.policyholder_id !== req.user!.id) {
          throw new AppError(403, 'FORBIDDEN', 'You can only bind your own quotes');
        }
        if (quote.status === 'REFERRED_UNDERWRITING') {
          throw new AppError(
            409,
            'UNDERWRITING_REQUIRED',
            'This quote requires explicit underwriter approval before binding'
          );
        }
        if (!['QUOTED', 'APPROVED'].includes(quote.status)) {
          throw new AppError(409, 'QUOTE_NOT_BINDABLE', `Quote in status '${quote.status}' cannot be bound`);
        }

        const policyNumber = `POL-2026-${String(Math.floor(10000 + Math.random() * 90000))}`;
        const polRes = await client.query(
          `INSERT INTO policies (
             policy_number, quote_id, product_id, policyholder_id, agent_id,
             status, effective_date, expiration_date, coverage_limit, deductible,
             annual_premium, waiting_period_days, exclusions, rule_version, insured_asset_metadata
           ) VALUES ($1,$2,$3,$4,$5,'ACTIVE',$6,$7,$8,$9,$10,$11,$12::jsonb,$13,$14::jsonb)
           RETURNING *`,
          [
            policyNumber,
            quote.id,
            quote.product_id,
            quote.policyholder_id,
            quote.agent_id,
            quote.effective_date,
            quote.expiration_date,
            quote.coverage_limit,
            quote.deductible,
            quote.calculated_annual_premium,
            quote.waiting_period_days,
            JSON.stringify(quote.exclusions),
            quote.rule_version,
            JSON.stringify(quote.insured_asset_metadata),
          ]
        );
        const createdPolicy = polRes.rows[0];

        await client.query(
          `INSERT INTO insured_parties (policy_id, full_name, relationship, is_primary)
           VALUES ($1, $2, 'PRIMARY_INSURED', TRUE)`,
          [createdPolicy.id, quote.holder_name]
        );

        await client.query(`UPDATE quotes SET status = 'BOUND', updated_at = NOW() WHERE id = $1`, [
          quote.id,
        ]);

        await writeAuditLog(client, {
          correlationId: req.requestId,
          actorId: req.user!.id,
          actorRole: req.user!.role,
          action: 'POLICY_ISSUED',
          entityType: 'POLICY',
          entityId: createdPolicy.id,
          afterState: { policyNumber, quoteId: quote.id, annualPremium: quote.calculated_annual_premium },
          ipAddress: req.ip,
        });
        return createdPolicy;
      });

      res.status(201).json({ data: policy, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
