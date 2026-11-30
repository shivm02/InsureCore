import crypto from 'node:crypto';
import { Router, Request, Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { query, withTransaction, writeAuditLog } from '../db/pool';
import { env } from '../config/env';
import { AppError } from '../lib/errors';
import { authenticate, signAccessToken } from '../middleware/auth';
import { runSandboxKycCheck } from '../integrations/identitySandbox';
import { UserRole } from '../types/express';

const router = Router();

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8).max(128),
});

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(10).max(128),
  fullName: z.string().min(2).max(160),
  phone: z.string().min(7).max(32).optional(),
  taxIdLast4: z.string().regex(/^\d{4}$/).optional(),
});

function hashToken(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

function setRefreshCookie(res: Response, rawToken: string): void {
  res.cookie('insurecore_refresh', rawToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.cookieSecure,
    maxAge: env.jwtRefreshTtlDays * 24 * 60 * 60 * 1000,
    path: '/api/v1/auth',
  });
}

router.get('/demo-accounts', (_req: Request, res: Response) => {
  res.json({
    data: {
      notice: 'Synthetic cohort evaluation accounts only — do not use real personal data.',
      defaultPassword: 'InsureCore2026!',
      accounts: [
        { role: 'POLICYHOLDER', name: 'Claire Bennett', email: 'claire.bennett@synthetic.insurecore.test' },
        { role: 'POLICYHOLDER', name: 'Devon Patel', email: 'devon.patel@synthetic.insurecore.test' },
        { role: 'AGENT', name: 'Marcus Vance', email: 'marcus.vance@synthetic.insurecore.test' },
        { role: 'UNDERWRITER', name: 'Elena Rostova', email: 'elena.rostova@synthetic.insurecore.test' },
        { role: 'CLAIMS_OFFICER', name: 'David Okonkwo', email: 'david.okonkwo@synthetic.insurecore.test' },
        { role: 'FINANCE_OFFICER', name: 'Hannah Lin', email: 'hannah.lin@synthetic.insurecore.test' },
        { role: 'ADMIN', name: 'Samuel Mercer', email: 'admin@synthetic.insurecore.test' },
      ],
    },
  });
});

router.post('/register', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const body = registerSchema.parse(req.body);
    const passwordHash = await bcrypt.hash(body.password, 10);

    const created = await withTransaction(async (client) => {
      const inserted = await client.query<{
        id: string;
        email: string;
        full_name: string;
        role: UserRole;
        kyc_status: string;
      }>(
        `INSERT INTO users (email, password_hash, full_name, role, phone, tax_id_last4, kyc_status)
         VALUES ($1, $2, $3, 'POLICYHOLDER', $4, $5, 'PENDING')
         RETURNING id, email, full_name, role, kyc_status`,
        [body.email.toLowerCase(), passwordHash, body.fullName, body.phone ?? null, body.taxIdLast4 ?? null]
      );
      const user = inserted.rows[0];
      await writeAuditLog(client, {
        correlationId: req.requestId,
        actorId: user.id,
        actorRole: user.role,
        action: 'USER_REGISTERED',
        entityType: 'USER',
        entityId: user.id,
        afterState: { email: user.email, role: user.role },
        ipAddress: req.ip,
        userAgent: req.header('user-agent'),
      });
      return user;
    });

    res.status(201).json({
      data: {
        id: created.id,
        email: created.email,
        fullName: created.full_name,
        role: created.role,
        kycStatus: created.kyc_status,
      },
      meta: { requestId: req.requestId },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/login', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const body = loginSchema.parse(req.body);
    const userRes = await query<{
      id: string;
      email: string;
      password_hash: string;
      full_name: string;
      role: UserRole;
      is_active: boolean;
      tax_id_last4: string | null;
      kyc_status: string;
    }>(
      `SELECT id, email, password_hash, full_name, role, is_active, tax_id_last4, kyc_status
       FROM users WHERE email = $1`,
      [body.email.toLowerCase()]
    );

    const user = userRes.rows[0];
    if (!user || !user.is_active) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    const ok = await bcrypt.compare(body.password, user.password_hash);
    if (!ok) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    const accessToken = signAccessToken({
      id: user.id,
      email: user.email,
      fullName: user.full_name,
      role: user.role,
    });

    const rawRefresh = crypto.randomBytes(48).toString('hex');
    const familyId = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + env.jwtRefreshTtlDays * 86_400_000);

    await withTransaction(async (client) => {
      await client.query(
        `INSERT INTO refresh_tokens (user_id, family_id, token_hash, expires_at)
         VALUES ($1, $2, $3, $4)`,
        [user.id, familyId, hashToken(rawRefresh), expiresAt]
      );
      await writeAuditLog(client, {
        correlationId: req.requestId,
        actorId: user.id,
        actorRole: user.role,
        action: 'AUTH_LOGIN',
        entityType: 'USER',
        entityId: user.id,
        ipAddress: req.ip,
        userAgent: req.header('user-agent'),
      });
    });

    setRefreshCookie(res, rawRefresh);
    res.json({
      data: {
        accessToken,
        refreshToken: rawRefresh,
        user: {
          id: user.id,
          email: user.email,
          fullName: user.full_name,
          role: user.role,
          kycStatus: user.kyc_status,
          maskedTaxId: user.tax_id_last4 ? `***-**-${user.tax_id_last4}` : null,
        },
      },
      meta: { requestId: req.requestId },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/refresh', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const rawRefresh: string | undefined =
      req.cookies?.insurecore_refresh ?? (req.body as { refreshToken?: string })?.refreshToken;
    if (!rawRefresh) {
      throw new AppError(401, 'MISSING_REFRESH_TOKEN', 'Refresh token is required');
    }
    const tokenHash = hashToken(rawRefresh);

    const rotated = await withTransaction(async (client) => {
      const tokenRes = await client.query<{
        id: string;
        user_id: string;
        family_id: string;
        expires_at: Date;
        revoked_at: Date | null;
      }>(
        `SELECT id, user_id, family_id, expires_at, revoked_at
         FROM refresh_tokens WHERE token_hash = $1 FOR UPDATE`,
        [tokenHash]
      );

      const rec = tokenRes.rows[0];
      if (!rec) {
        throw new AppError(401, 'INVALID_REFRESH_TOKEN', 'Refresh token is invalid');
      }
      if (rec.revoked_at) {
        await client.query(
          `UPDATE refresh_tokens SET revoked_at = NOW() WHERE family_id = $1 AND revoked_at IS NULL`,
          [rec.family_id]
        );
        throw new AppError(401, 'REFRESH_TOKEN_REUSE_DETECTED', 'Session revoked due to token reuse');
      }
      if (new Date(rec.expires_at) <= new Date()) {
        throw new AppError(401, 'REFRESH_TOKEN_EXPIRED', 'Refresh token has expired');
      }

      await client.query(`UPDATE refresh_tokens SET revoked_at = NOW() WHERE id = $1`, [rec.id]);

      const userRes = await client.query<{
        id: string;
        email: string;
        full_name: string;
        role: UserRole;
      }>(`SELECT id, email, full_name, role FROM users WHERE id = $1 AND is_active = TRUE`, [
        rec.user_id,
      ]);
      const user = userRes.rows[0];
      if (!user) throw new AppError(401, 'USER_DISABLED', 'User account is inactive');

      const nextRaw = crypto.randomBytes(48).toString('hex');
      const nextExp = new Date(Date.now() + env.jwtRefreshTtlDays * 86_400_000);
      await client.query(
        `INSERT INTO refresh_tokens (user_id, family_id, token_hash, expires_at)
         VALUES ($1, $2, $3, $4)`,
        [user.id, rec.family_id, hashToken(nextRaw), nextExp]
      );

      const accessToken = signAccessToken({
        id: user.id,
        email: user.email,
        fullName: user.full_name,
        role: user.role,
      });

      return { accessToken, nextRaw, user };
    });

    setRefreshCookie(res, rotated.nextRaw);
    res.json({
      data: {
        accessToken: rotated.accessToken,
        user: {
          id: rotated.user.id,
          email: rotated.user.email,
          fullName: rotated.user.full_name,
          role: rotated.user.role,
        },
      },
      meta: { requestId: req.requestId },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/logout', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const rawRefresh: string | undefined =
      req.cookies?.insurecore_refresh ?? (req.body as { refreshToken?: string })?.refreshToken;
    if (rawRefresh) {
      await query(
        `UPDATE refresh_tokens SET revoked_at = NOW() WHERE token_hash = $1 AND revoked_at IS NULL`,
        [hashToken(rawRefresh)]
      );
    }
    res.clearCookie('insurecore_refresh', { path: '/api/v1/auth' });
    res.json({ data: { loggedOut: true }, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});

router.get('/me', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const r = await query<{
      id: string;
      email: string;
      full_name: string;
      role: UserRole;
      phone: string | null;
      tax_id_last4: string | null;
      kyc_status: string;
    }>(
      `SELECT id, email, full_name, role, phone, tax_id_last4, kyc_status FROM users WHERE id = $1`,
      [req.user!.id]
    );
    const u = r.rows[0];
    if (!u) throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
    res.json({
      data: {
        id: u.id,
        email: u.email,
        fullName: u.full_name,
        role: u.role,
        phone: u.phone,
        kycStatus: u.kyc_status,
        maskedTaxId: u.tax_id_last4 ? `***-**-${u.tax_id_last4}` : null,
      },
      meta: { requestId: req.requestId },
    });
  } catch (err) {
    next(err);
  }
});

const kycSchema = z.object({
  documentLast4: z.string().regex(/^\d{4}$/),
});

router.post('/kyc/verify', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { documentLast4 } = kycSchema.parse(req.body);
    const result = await runSandboxKycCheck({
      fullName: req.user!.fullName,
      documentLast4,
    });
    await withTransaction(async (client) => {
      await client.query(`UPDATE users SET kyc_status = $1, tax_id_last4 = $2, updated_at = NOW() WHERE id = $3`, [
        result.status,
        documentLast4,
        req.user!.id,
      ]);
      await writeAuditLog(client, {
        correlationId: req.requestId,
        actorId: req.user!.id,
        actorRole: req.user!.role,
        action: 'KYC_SANDBOX_VERIFIED',
        entityType: 'USER',
        entityId: req.user!.id,
        afterState: { status: result.status, referenceId: result.referenceId, isSandboxMock: true },
        ipAddress: req.ip,
      });
    });
    res.json({ data: result, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});

export default router;
