import crypto from 'node:crypto';
import { Request, Response, NextFunction } from 'express';
import { query } from '../db/pool';
import { AppError } from '../lib/errors';

export function idempotentMutation(endpointKey: string) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const idemKey = req.header('Idempotency-Key')?.trim();
    if (!idemKey || !req.user) {
      next();
      return;
    }
    if (idemKey.length > 128) {
      next(new AppError(400, 'INVALID_IDEMPOTENCY_KEY', 'Idempotency-Key must be <= 128 chars'));
      return;
    }

    const requestHash = crypto
      .createHash('sha256')
      .update(`${req.method}|${req.originalUrl}|${JSON.stringify(req.body ?? {})}`)
      .digest('hex');

    try {
      const existing = await query<{
        request_hash: string;
        status_code: number;
        response_body: unknown;
      }>(
        `SELECT request_hash, status_code, response_body
         FROM idempotency_keys
         WHERE user_id = $1 AND endpoint = $2 AND idempotency_key = $3`,
        [req.user.id, endpointKey, idemKey]
      );

      if (existing.rows.length > 0) {
        const row = existing.rows[0];
        if (row.request_hash !== requestHash) {
          next(
            new AppError(
              409,
              'IDEMPOTENCY_PAYLOAD_MISMATCH',
              'Idempotency-Key was already used with a different request target or payload'
            )
          );
          return;
        }
        res.setHeader('X-Idempotent-Replayed', 'true');
        res.status(row.status_code).json(row.response_body);
        return;
      }

      const originalJson = res.json.bind(res);
      res.json = ((body: unknown) => {
        if (res.statusCode >= 200 && res.statusCode < 300 && req.user) {
          query(
            `INSERT INTO idempotency_keys (user_id, endpoint, idempotency_key, request_hash, status_code, response_body)
             VALUES ($1, $2, $3, $4, $5, $6::jsonb)
             ON CONFLICT (user_id, endpoint, idempotency_key) DO NOTHING`,
            [req.user.id, endpointKey, idemKey, requestHash, res.statusCode, JSON.stringify(body)]
          ).catch(() => undefined);
        }
        return originalJson(body);
      }) as Response['json'];

      next();
    } catch (err) {
      next(err);
    }
  };
}
