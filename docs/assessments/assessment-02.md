# Assessment 02 — Insurance Backend APIs

## Scope & Implementation Location
- **Code / Artifacts:** `apps/api/src/modules`
- **Technologies:** Express 4, TypeScript, Zod, Pino, PostgreSQL, Supertest, Vitest

## Design & Engineering Decisions
Versioned /api/v1 REST APIs for auth, products, quotes, underwriting, policies, endorsements, renewals, claims, evidence, assessments, appeals, settlements, webhooks, and audit logs.

## Verification & Execution
```bash
npm --workspace=apps/api run typecheck && npm --workspace=apps/api run test
```
