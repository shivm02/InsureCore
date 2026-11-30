import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { AppError } from '../lib/errors';
import { AuthUser, UserRole } from '../types/express';

export function signAccessToken(user: AuthUser): string {
  return jwt.sign(
    { sub: user.id, email: user.email, fullName: user.fullName, role: user.role },
    env.jwtAccessSecret,
    { expiresIn: env.jwtAccessTtl as jwt.SignOptions['expiresIn'] }
  );
}

export function authenticate(req: Request, _res: Response, next: NextFunction): void {
  const authHeader = req.header('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    next(new AppError(401, 'UNAUTHORIZED', 'Missing or invalid Bearer access token'));
    return;
  }

  const token = authHeader.slice(7).trim();
  try {
    const payload = jwt.verify(token, env.jwtAccessSecret) as {
      sub: string;
      email: string;
      fullName: string;
      role: UserRole;
    };
    req.user = {
      id: payload.sub,
      email: payload.email,
      fullName: payload.fullName,
      role: payload.role,
    };
    next();
  } catch {
    next(new AppError(401, 'TOKEN_EXPIRED_OR_INVALID', 'Access token is invalid or expired'));
  }
}

export function requireRoles(...allowed: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new AppError(401, 'UNAUTHORIZED', 'Authentication required'));
      return;
    }
    if (!allowed.includes(req.user.role)) {
      next(
        new AppError(
          403,
          'FORBIDDEN_ROLE',
          `Role '${req.user.role}' is not authorized to perform this action`
        )
      );
      return;
    }
    next();
  };
}
