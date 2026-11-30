export type UserRole =
  | 'POLICYHOLDER'
  | 'AGENT'
  | 'UNDERWRITER'
  | 'CLAIMS_OFFICER'
  | 'FINANCE_OFFICER'
  | 'ADMIN';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      requestId: string;
      rawBody?: Buffer;
    }
  }
}
