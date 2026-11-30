# InsureCore Incident Response & Postmortem Playbooks (Assessment 15)

## Incident 1 — Duplicate Settlement Attempt (Double-Payout Risk)
- **Reproduction:** Submit payout against already-`SETTLED` claim `CLM-2026-00893` (`55555555-5555-4555-8555-555555555503`) with a fresh `Idempotency-Key`.
- **Controls:** Mandatory `Idempotency-Key` replay, PostgreSQL `FOR UPDATE` row lock, partial unique index `uq_settlement_one_active_per_claim`, and trigger `trg_settlement_immutability`.
- **Regression Test:** `apps/api/tests/integration.claims.and.incidents.test.ts`.

## Incident 2 — Incorrect Premium Calculation (Float Drift / Unversioned Rules)
- **Controls:** Pure `decimal.Decimal` (`ROUND_HALF_UP`), immutable semver `RULE_REGISTRY` (`v1.0.0`, `v2.0.0`, `v2.1.0`), and `scripts/check-governance.mjs` banning `float()` in `rules.py`.
- **Regression Test:** `services/analytics/tests/test_engine_and_analytics.py` + `benchmarks/run_benchmark.py`.

## Incident 3 — Missing Evidence Bypassing Claim Approval
- **Controls:** `POST /api/v1/claims/:id/assess` queries `claim_documents` inside the locked transaction and re-validates completeness via FastAPI, rejecting incomplete claims with `422 MISSING_REQUIRED_EVIDENCE`.

## Incident 4 — Unauthorized Document Access (Cross-Policyholder IDOR)
- **Reproduction:** Devon Patel requests signed URL for Claire Bennett's evidence on `CLM-2026-00891`.
- **Controls:** Private S3/Silo bucket, server-side RBAC/ABAC ownership verification, 60s signed URLs, and immutable audit logging (`UNAUTHORIZED_DOCUMENT_ACCESS_BLOCKED`).

## Incident 5 — Failed Claim Workflow Background Job
- **Controls:** BullMQ exponential backoff retries (3 attempts), Dead-Letter persistence in PostgreSQL `failed_jobs`, and Admin controlled replay via `POST /api/v1/admin/failed-jobs/:id/replay`.
