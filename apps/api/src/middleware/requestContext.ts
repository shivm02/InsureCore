import crypto from 'node:crypto';
import { Request, Response, NextFunction } from 'express';
import { logger } from '../lib/logger';
import { recordHttpMetric } from '../lib/metrics';

export function requestContextMiddleware(req: Request, res: Response, next: NextFunction): void {
  const incomingId = req.header('X-Request-Id');
  req.requestId = incomingId && incomingId.length <= 64 ? incomingId : crypto.randomUUID();
  res.setHeader('X-Request-Id', req.requestId);

  const startedAt = Date.now();
  res.on('finish', () => {
    const durationMs = Date.now() - startedAt;
    const routePath = req.baseUrl ? `${req.baseUrl}${req.route?.path ?? ''}` : req.path;
    recordHttpMetric(req.method, routePath, res.statusCode);
    logger.info({
      requestId: req.requestId,
      method: req.method,
      path: req.originalUrl,
      statusCode: res.statusCode,
      durationMs,
      actorId: req.user?.id,
      actorRole: req.user?.role,
    });
  });

  next();
}
