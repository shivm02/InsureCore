# Assessment 03 — Insurance Database

## Scope & Implementation Location
- **Code / Artifacts:** `db/migrations & db/seeds`
- **Technologies:** PostgreSQL 16, SQL migrations, triggers, partial unique indexes, NUMERIC(14,2)

## Design & Engineering Decisions
Normalized relational schema with exact monetary types, active-claim dedup index, single-active-settlement index, and append-only audit_logs trigger.

## Verification & Execution
```bash
npm --workspace=apps/api run db:migrate && npm --workspace=apps/api run db:seed
```
