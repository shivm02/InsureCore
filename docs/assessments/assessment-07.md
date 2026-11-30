# Assessment 07 — Claims Workflow Engine

## Scope & Implementation Location
- **Code / Artifacts:** `apps/api/src/modules/claims & apps/worker`
- **Technologies:** Explicit FSM, FOR UPDATE row locks, Idempotency-Key, BullMQ + DLQ

## Design & Engineering Decisions
End-to-end claim submission, completeness checks, assignment, version-locked assessment, appeals, settlement, and DLQ recovery.

## Verification & Execution
```bash
npm --workspace=apps/api run test
```
