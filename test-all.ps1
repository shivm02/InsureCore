<#
.SYNOPSIS
  Executes all InsureCore verification suites across Assessments 01-15.
#>
$ErrorActionPreference = "Stop"

Write-Host "`n[1/5] Assessment 10 - Git Change Governance Validator" -ForegroundColor Cyan
node scripts/check-governance.mjs

Write-Host "`n[2/5] Assessments 05 & 06 - Python Decimal Engine, Analytics & HTTPX Tests" -ForegroundColor Cyan
docker compose exec -T analytics pytest -v

Write-Host "`n[3/5] Assessment 05 - 2,000-Iteration Decimal Benchmark" -ForegroundColor Cyan
docker compose exec -T analytics python benchmarks/run_benchmark.py

Write-Host "`n[4/5] Assessment 15 - Live 5-Incident Simulation Harness" -ForegroundColor Cyan
node scripts/simulate-incidents.mjs

Write-Host "`n[5/5] Assessments 01, 02, 04, 07, 08, 12 - Local Vitest Suites (if node_modules installed)" -ForegroundColor Cyan
if (Test-Path "node_modules") {
  $env:DATABASE_URL = "postgresql://insurecore_app:change_me_local_pg_password_2026@localhost:5442/insurecore"
  $env:ANALYTICS_SERVICE_URL = "http://localhost:8012"
  npm --workspace=apps/api run test
  npm --workspace=apps/web run test
} else {
  Write-Host "Tip: Run 'npm install' once locally to also execute host Vitest & Playwright suites." -ForegroundColor Yellow
}

Write-Host "`nALL INSURECORE ASSESSMENT CHECKS COMPLETED." -ForegroundColor Green
