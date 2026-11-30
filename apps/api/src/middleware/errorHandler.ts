import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../lib/errors';
import { logger } from '../lib/logger';
import { metrics } from '../lib/metrics';

interface PgError extends Error {
  code?: string;
  constraint?: string;
}

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  const requestId = req.requestId ?? 'unknown';

  if (err instanceof AppError) {
    const status = err.statusCode ?? 400;
    res.status(status).json({
      error: {
        code: err.code,
        message: err.message,
        details: err.details,
        requestId,
      },
    });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Input validation failed',
        details: err.errors.map((e) => ({ path: e.path.join('.'), message: e.message })),
        requestId,
      },
    });
    return;
  }

  const pgErr = err as PgError;
  if (pgErr && typeof pgErr.code === 'string') {
    if (pgErr.code === '23505') {
      if (pgErr.constraint === 'uq_settlement_one_active_per_claim') {
        metrics.settlementConflictTotal += 1;
        res.status(409).json({
          error: {
            code: 'DUPLICATE_SETTLEMENT_BLOCKED',
            message: 'This claim already has an active or completed settlement payout',
            requestId,
          },
        });
        return;
      }
      if (pgErr.constraint === 'uq_claims_active_dedup') {
        res.status(409).json({
          error: {
            code: 'DUPLICATE_CLAIM_DETECTED',
            message: 'An active claim already exists for this policy, incident date, and category',
            requestId,
          },
        });
        return;
      }
      res.status(409).json({
        error: {
          code: 'CONFLICT',
          message: 'A conflicting record already exists',
          requestId,
        },
      });
      return;
    }
    if (pgErr.code === '42501') {
      res.status(403).json({
        error: {
          code: 'IMMUTABLE_AUDIT_VIOLATION',
          message: 'Audit history records are strictly append-only',
          requestId,
        },
      });
      return;
    }
  }

  logger.error({ err, requestId }, 'Unhandled server error');
  res.status(500).json({
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected error occurred. Reference the requestId when contacting support.',
      requestId,
    },
  });
}
