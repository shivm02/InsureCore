# Assessment 15 — Insurance Incident Simulation

## Scope & Implementation Location
- **Code / Artifacts:** `docs/incidents/INCIDENT_RUNBOOKS.md & scripts/simulate-incidents.mjs`
- **Technologies:** Live incident harness, runbooks, regression tests

## Design & Engineering Decisions
Reproduces, investigates, fixes, and regression-tests duplicate settlement, premium drift, missing evidence bypass, IDOR document access, and failed jobs.

## Verification & Execution
```bash
node scripts/simulate-incidents.mjs
```
