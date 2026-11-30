#!/usr/bin/env bash
set -euo pipefail

echo "[1/5] Assessment 10 — Git Change Governance"
node scripts/check-governance.mjs

echo "[2/5] Assessments 05 & 06 — Python Pytest & HTTPX Suite"
docker compose exec -T analytics pytest -v

echo "[3/5] Assessment 05 — Decimal Benchmark"
docker compose exec -T analytics python benchmarks/run_benchmark.py

echo "[4/5] Assessment 15 — Live 5-Incident Simulation"
node scripts/simulate-incidents.mjs

echo "[5/5] Assessments 01/02/04/07/08/12 — Local Vitest Suites"
if [ -d node_modules ]; then
  DATABASE_URL="postgresql://insurecore_app:change_me_local_pg_password_2026@localhost:5442/insurecore" \
  ANALYTICS_SERVICE_URL="http://localhost:8012" \
  npm --workspace=apps/api run test
  npm --workspace=apps/web run test
fi
echo "ALL INSURECORE ASSESSMENT CHECKS COMPLETED."
