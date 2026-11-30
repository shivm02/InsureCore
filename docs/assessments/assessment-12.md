# Assessment 12 — Claims & Policy Testing

## Scope & Implementation Location
- **Code / Artifacts:** `apps/api/tests, services/analytics/tests, apps/web/e2e`
- **Technologies:** Vitest, Supertest, pytest, React Testing Library, Playwright

## Design & Engineering Decisions
Tests policy expiry boundaries, waiting periods, exclusions, coverage caps, duplicate claims, concurrent approvals, payout idempotency, and document authorization.

## Verification & Execution
```bash
npm --workspace=apps/api run test && cd services/analytics && pytest -v
```
