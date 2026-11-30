# Assessment 05 — Python Premium & Eligibility Engine

## Scope & Implementation Location
- **Code / Artifacts:** `services/analytics/app/engine`
- **Technologies:** Python 3.12, FastAPI, Pydantic v2, decimal.Decimal (ROUND_HALF_UP)

## Design & Engineering Decisions
Pure Decimal rating calculator (v1.0.0, v2.0.0, v2.1.0), exact-day endorsement proration, policy eligibility evaluator, and 2,000-iteration benchmark.

## Verification & Execution
```bash
cd services/analytics && pytest -v && python benchmarks/run_benchmark.py
```
