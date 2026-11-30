import fs from 'node:fs';
import path from 'node:path';
import { Router, Request, Response, NextFunction } from 'express';
import { pool, query, writeAuditLog } from '../db/pool';
import { AppError } from '../lib/errors';
import { renderPrometheusMetrics } from '../lib/metrics';
import { authenticate, requireRoles } from '../middleware/auth';
import { fetchAnalyticsSummary } from '../integrations/analyticsClient';
import { enqueueWorkflowJob } from '../integrations/notificationQueue';

const router = Router();

router.get('/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok', service: 'insurecore-api', timestamp: new Date().toISOString() });
});

router.get('/ready', async (_req: Request, res: Response) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ready', postgres: 'ok' });
  } catch {
    res.status(503).json({ status: 'degraded', postgres: 'unreachable' });
  }
});

router.get('/metrics', (_req: Request, res: Response) => {
  res.setHeader('Content-Type', 'text/plain; version=0.0.4');
  res.send(renderPrometheusMetrics());
});

router.get('/docs/openapi.yaml', (_req: Request, res: Response, next: NextFunction) => {
  const candidates = [
    path.resolve(process.cwd(), 'docs/openapi.yaml'),
    path.resolve(process.cwd(), '../../docs/openapi.yaml'),
    path.resolve(__dirname, '../../../../docs/openapi.yaml'),
  ];
  for (const file of candidates) {
    if (fs.existsSync(file)) {
      res.setHeader('Content-Type', 'application/yaml');
      res.send(fs.readFileSync(file, 'utf8'));
      return;
    }
  }
  next(new AppError(404, 'OPENAPI_NOT_FOUND', 'OpenAPI specification file not found'));
});

router.get('/docs', (_req: Request, res: Response) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>InsureCore API Reference (OpenAPI 3.1)</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; margin: 0; background: #F7F6F2; color: #161B19; }
    header { background: #111A17; color: #fff; padding: 20px 32px; display: flex; justify-content: space-between; align-items: center; }
    main { max-width: 960px; margin: 32px auto; padding: 0 24px; }
    .card { background: #fff; border: 1px solid #E4E2DC; border-radius: 6px; padding: 24px; }
    a { color: #0F4C3A; font-weight: 600; }
    pre { background: #111A17; color: #E4E2DC; padding: 16px; border-radius: 4px; overflow-x: auto; font-size: 13px; }
  </style>
</head>
<body>
  <header>
    <div><strong>InsureCore</strong> · OpenAPI 3.1 Contract</div>
    <a href="/api/v1/docs/openapi.yaml" style="color:#6EE7B7;">Download openapi.yaml</a>
  </header>
  <main>
    <div class="card">
      <h2>REST API v1 Endpoints</h2>
      <p>Machine-readable OpenAPI YAML is served at <a href="/api/v1/docs/openapi.yaml">/api/v1/docs/openapi.yaml</a>. Import <code>docs/postman/insurecore.postman_collection.json</code> into Postman for automated test assertions.</p>
      <pre>
POST     /api/v1/auth/login
POST     /api/v1/auth/refresh
POST     /api/v1/auth/kyc/verify
GET      /api/v1/products
GET|POST /api/v1/quotes
POST     /api/v1/quotes/:id/underwrite
POST     /api/v1/quotes/:id/bind
GET      /api/v1/policies
POST     /api/v1/policies/:id/endorsements
POST     /api/v1/policies/:id/renewals
GET|POST /api/v1/claims
POST     /api/v1/claims/:id/documents
GET      /api/v1/claims/:id/documents/:docId/download
POST     /api/v1/claims/:id/assign
POST     /api/v1/claims/:id/assess
POST     /api/v1/claims/:id/appeals
GET      /api/v1/settlements
POST     /api/v1/settlements/execute  (Requires Idempotency-Key)
POST     /api/v1/settlements/webhooks/payment (HMAC-SHA256 verified)
GET      /api/v1/analytics/summary
GET      /api/v1/audit-logs
      </pre>
    </div>
  </main>
</body>
</html>`);
});

router.get(
  '/analytics/summary',
  authenticate,
  requireRoles('UNDERWRITER', 'CLAIMS_OFFICER', 'FINANCE_OFFICER', 'ADMIN'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const report = await fetchAnalyticsSummary(req.requestId);
      res.json({ data: report, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/audit-logs',
  authenticate,
  requireRoles('UNDERWRITER', 'CLAIMS_OFFICER', 'FINANCE_OFFICER', 'ADMIN'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const entityType = typeof req.query.entityType === 'string' ? req.query.entityType.toUpperCase() : null;
      const limit = Math.min(200, Math.max(1, Number(req.query.limit ?? 50)));
      const result = await query(
        `SELECT a.*, u.full_name AS actor_name, u.email AS actor_email
         FROM audit_logs a
         LEFT JOIN users u ON u.id = a.actor_id
         WHERE ($1::text IS NULL OR a.entity_type = $1)
         ORDER BY a.created_at DESC
         LIMIT $2`,
        [entityType, limit]
      );
      res.json({ data: result.rows, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/admin/failed-jobs',
  authenticate,
  requireRoles('ADMIN'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await query(`SELECT * FROM failed_jobs ORDER BY created_at DESC LIMIT 100`);
      res.json({ data: result.rows, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/admin/failed-jobs/:id/replay',
  authenticate,
  requireRoles('ADMIN'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const jobRes = await query(`SELECT * FROM failed_jobs WHERE id = $1`, [req.params.id]);
      const job = jobRes.rows[0];
      if (!job) throw new AppError(404, 'FAILED_JOB_NOT_FOUND', 'Failed job record not found');

      const sanitizedPayload = { ...(job.payload as Record<string, unknown>), simulateFailure: false };
      await enqueueWorkflowJob(job.job_name, sanitizedPayload, `replay-${job.id}-${Date.now()}`);

      const upd = await query(
        `UPDATE failed_jobs SET status = 'REPLAYED', replayed_by = $1, replayed_at = NOW()
         WHERE id = $2 RETURNING *`,
        [req.user!.id, job.id]
      );
      await writeAuditLog(pool, {
        correlationId: req.requestId,
        actorId: req.user!.id,
        actorRole: req.user!.role,
        action: 'FAILED_JOB_REPLAYED',
        entityType: 'FAILED_JOB',
        entityId: job.id,
        ipAddress: req.ip,
      });

      res.json({ data: upd.rows[0], meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/admin/simulate-failed-job',
  authenticate,
  requireRoles('ADMIN'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const reason =
        typeof (req.body as { reason?: string })?.reason === 'string'
          ? (req.body as { reason: string }).reason
          : 'Simulated SMTP gateway timeout during claim settlement notification (Assessment 15)';

      const ins = await query(
        `INSERT INTO failed_jobs (queue_name, job_id, job_name, payload, error_message, attempts_made, status)
         VALUES ('insurecore-workflow', $1, 'send-notification', $2::jsonb, $3, 3, 'DEAD_LETTER')
         RETURNING *`,
        [
          `incident-drill-${Date.now()}`,
          JSON.stringify({
            email: 'claire.bennett@synthetic.insurecore.test',
            template: 'SETTLEMENT_PAID',
            subject: 'InsureCore Settlement Notification (Incident Drill)',
            message: 'Controlled dead-letter recovery verification.',
            simulateFailure: true,
            correlationId: req.requestId,
          }),
          reason,
        ]
      );

      await writeAuditLog(pool, {
        correlationId: req.requestId,
        actorId: req.user!.id,
        actorRole: req.user!.role,
        action: 'INCIDENT_FAILED_JOB_SIMULATED',
        entityType: 'FAILED_JOB',
        entityId: ins.rows[0].id,
        afterState: { reason, status: 'DEAD_LETTER' },
        ipAddress: req.ip,
      });

      res.status(201).json({ data: ins.rows[0], meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

export default router;

