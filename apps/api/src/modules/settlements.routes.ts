import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { query, withTransaction, writeAuditLog } from '../db/pool';
import { AppError } from '../lib/errors';
import { metrics } from '../lib/metrics';
import { authenticate, requireRoles } from '../middleware/auth';
import { dispatchSandboxPayout, verifyWebhookSignature } from '../integrations/paymentSandbox';
import { enqueueWorkflowJob } from '../integrations/notificationQueue';

const router = Router();

router.get('/', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const isPolicyholder = req.user!.role === 'POLICYHOLDER';
    const result = await query(
      `SELECT s.*, c.claim_number, p.policy_number, u.full_name AS policyholder_name,
              fo.full_name AS finance_officer_name
       FROM settlements s
       JOIN claims c ON c.id = s.claim_id
       JOIN policies p ON p.id = c.policy_id
       JOIN users u ON u.id = c.policyholder_id
       JOIN users fo ON fo.id = s.finance_officer_id
       WHERE ($1::boolean = FALSE OR c.policyholder_id = $2)
       ORDER BY s.created_at DESC
       LIMIT 100`,
      [isPolicyholder, req.user!.id]
    );
    res.json({ data: result.rows, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});

const executeSettlementSchema = z.object({
  claimId: z.string().uuid(),
  paymentMethod: z.enum(['ACH_SANDBOX', 'WIRE_SANDBOX']).default('ACH_SANDBOX'),
});

router.post(
  '/execute',
  authenticate,
  requireRoles('FINANCE_OFFICER', 'ADMIN'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const idempotencyKey = req.header('Idempotency-Key')?.trim();
      if (!idempotencyKey || idempotencyKey.length < 6 || idempotencyKey.length > 128) {
        throw new AppError(
          400,
          'IDEMPOTENCY_KEY_REQUIRED',
          'A unique Idempotency-Key header (6-128 chars) is mandatory for settlement execution'
        );
      }

      const body = executeSettlementSchema.parse(req.body);

      const outcome = await withTransaction(async (client) => {
        const existingByKey = await client.query(
          `SELECT * FROM settlements WHERE idempotency_key = $1`,
          [idempotencyKey]
        );
        if (existingByKey.rows.length > 0) {
          const prev = existingByKey.rows[0];
          if (prev.claim_id !== body.claimId) {
            throw new AppError(
              409,
              'IDEMPOTENCY_KEY_MISMATCH',
              'Idempotency-Key was already used for a different claim'
            );
          }
          return { settlement: prev, replayed: true, holderEmail: null as string | null, claimNumber: '' };
        }

        const cRes = await client.query(
          `SELECT c.*, u.full_name AS holder_name, u.email AS holder_email
           FROM claims c JOIN users u ON u.id = c.policyholder_id
           WHERE c.id = $1 FOR UPDATE OF c`,
          [body.claimId]
        );
        const claim = cRes.rows[0];
        if (!claim) throw new AppError(404, 'CLAIM_NOT_FOUND', 'Claim not found');

        if (claim.status === 'SETTLED') {
          metrics.settlementConflictTotal += 1;
          throw new AppError(
            409,
            'DUPLICATE_SETTLEMENT_BLOCKED',
            `Claim ${claim.claim_number} has already been settled and cannot be paid twice`
          );
        }
        if (!['APPROVED', 'APPEAL_APPROVED'].includes(claim.status)) {
          throw new AppError(
            409,
            'CLAIM_NOT_APPROVED',
            `Claim in status '${claim.status}' is not eligible for settlement`
          );
        }
        if (!claim.approved_amount || Number(claim.approved_amount) <= 0) {
          throw new AppError(422, 'INVALID_APPROVED_AMOUNT', 'Claim must have a positive approved amount');
        }

        const settlementNumber = `STL-2026-${String(Math.floor(10000 + Math.random() * 90000))}`;
        const pendingRes = await client.query(
          `INSERT INTO settlements (
             settlement_number, claim_id, finance_officer_id, amount, currency,
             status, idempotency_key, payment_method
           ) VALUES ($1,$2,$3,$4,'USD','PROCESSING',$5,$6)
           RETURNING *`,
          [
            settlementNumber,
            claim.id,
            req.user!.id,
            claim.approved_amount,
            idempotencyKey,
            body.paymentMethod,
          ]
        );

        const payout = await dispatchSandboxPayout({
          settlementNumber,
          amount: String(claim.approved_amount),
          currency: 'USD',
          idempotencyKey,
          recipientName: claim.holder_name,
        });

        const finalRes = await client.query(
          `UPDATE settlements
           SET status = $1,
               provider_reference = $2,
               failure_reason = $3,
               settled_at = CASE WHEN $1 = 'SETTLED' THEN NOW() ELSE NULL END,
               updated_at = NOW()
           WHERE id = $4 RETURNING *`,
          [payout.status, payout.providerReference, payout.failureReason ?? null, pendingRes.rows[0].id]
        );

        if (payout.status === 'SETTLED') {
          await client.query(
            `UPDATE claims SET status = 'SETTLED', version = version + 1, updated_at = NOW() WHERE id = $1`,
            [claim.id]
          );
        }

        await writeAuditLog(client, {
          correlationId: req.requestId,
          actorId: req.user!.id,
          actorRole: req.user!.role,
          action: payout.status === 'SETTLED' ? 'SETTLEMENT_COMPLETED' : 'SETTLEMENT_FAILED',
          entityType: 'SETTLEMENT',
          entityId: finalRes.rows[0].id,
          afterState: {
            settlementNumber,
            claimId: claim.id,
            amount: claim.approved_amount,
            providerReference: payout.providerReference,
            status: payout.status,
          },
          ipAddress: req.ip,
        });

        return {
          settlement: finalRes.rows[0],
          replayed: false,
          holderEmail: claim.holder_email as string,
          claimNumber: claim.claim_number as string,
        };
      });

      if (outcome.replayed) {
        res.setHeader('X-Idempotent-Replayed', 'true');
        res.status(200).json({ data: outcome.settlement, meta: { requestId: req.requestId, replayed: true } });
        return;
      }

      if (outcome.settlement.status === 'SETTLED') {
        metrics.settlementsCompletedTotal += 1;
        if (outcome.holderEmail) {
          await enqueueWorkflowJob(
            'send-notification',
            {
              email: outcome.holderEmail,
              template: 'SETTLEMENT_PAID',
              subject: `InsureCore Settlement ${outcome.settlement.settlement_number} Disbursed`,
              message: `Settlement of $${outcome.settlement.amount} for claim ${outcome.claimNumber} has been disbursed (Sandbox Ref: ${outcome.settlement.provider_reference}).`,
              correlationId: req.requestId,
            },
            `settlement-${outcome.settlement.id}`
          );
        }
      }

      res.status(201).json({ data: outcome.settlement, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

router.post('/webhooks/payment', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const rawBody = req.rawBody ?? Buffer.from(JSON.stringify(req.body ?? {}), 'utf8');
    const sig = req.header('X-InsureCore-Signature');
    const ts = req.header('X-InsureCore-Timestamp');
    const verification = verifyWebhookSignature(sig, ts, rawBody);

    if (!verification.valid) {
      throw new AppError(401, 'INVALID_WEBHOOK_SIGNATURE', verification.reason ?? 'Invalid webhook signature');
    }

    const event = z
      .object({
        eventId: z.string().min(4).max(128),
        eventType: z.enum(['payout.settled', 'payout.failed', 'payout.reversed']),
        providerReference: z.string().min(4),
      })
      .parse(req.body);

    const processed = await withTransaction(async (client) => {
      const dup = await client.query(`SELECT id FROM webhook_events WHERE event_id = $1`, [event.eventId]);
      if (dup.rows.length > 0) {
        return { duplicate: true };
      }

      await client.query(
        `INSERT INTO webhook_events (provider, event_id, event_type, signature_valid, payload, processed_at)
         VALUES ('PAYMENT_SANDBOX', $1, $2, TRUE, $3::jsonb, NOW())`,
        [event.eventId, event.eventType, JSON.stringify(event)]
      );

      if (event.eventType === 'payout.reversed') {
        await client.query(
          `UPDATE settlements SET status = 'REVERSED', updated_at = NOW() WHERE provider_reference = $1`,
          [event.providerReference]
        );
      }

      await writeAuditLog(client, {
        correlationId: req.requestId,
        actorRole: 'WEBHOOK_PROVIDER',
        action: `WEBHOOK_${event.eventType.toUpperCase().replace('.', '_')}`,
        entityType: 'WEBHOOK_EVENT',
        entityId: event.eventId,
        afterState: event,
        ipAddress: req.ip,
      });
      return { duplicate: false };
    });

    res.json({ data: { received: true, ...processed }, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});

export default router;
