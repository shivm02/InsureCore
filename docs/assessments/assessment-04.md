# Assessment 04 — Insurance Access Security

## Scope & Implementation Location
- **Code / Artifacts:** `apps/api/src/middleware & auth.routes.ts`
- **Technologies:** JWT + rotating HttpOnly refresh tokens, RBAC/ABAC, PII log redaction

## Design & Engineering Decisions
Server-side role and record-level authorization, 60s signed S3 document URLs, unauthorized attempt audit logging, masked tax IDs, Helmet, and rate limiting.

## Verification & Execution
```bash
npm --workspace=apps/api run test
```
