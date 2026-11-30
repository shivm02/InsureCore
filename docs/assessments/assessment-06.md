# Assessment 06 — FastAPI Claims Analytics

## Scope & Implementation Location
- **Code / Artifacts:** `services/analytics/app/analytics`
- **Technologies:** Python 3.12, FastAPI, Pydantic, Modified Z-score anomaly detection

## Design & Engineering Decisions
Claim volumes, SLA turnaround percentiles, loss ratio, and explainable advisory anomaly indicators with automated_decision_prohibited guardrail.

## Verification & Execution
```bash
cd services/analytics && pytest -v
```
