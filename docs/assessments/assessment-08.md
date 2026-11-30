# Assessment 08 — Insurance Integrations

## Scope & Implementation Location
- **Code / Artifacts:** `apps/api/src/integrations`
- **Technologies:** HMAC-SHA256 Payment Sandbox, S3/Silo Storage, KYC Sandbox, Mailpit/SMS

## Design & Engineering Decisions
Timing-safe webhook verification + replay window, private S3 uploads with SHA-256 checksums, deterministic KYC mock, timeout/retry wrappers.

## Verification & Execution
```bash
npm --workspace=apps/api run test
```
