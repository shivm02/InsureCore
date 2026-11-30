<#
.SYNOPSIS
  One-command InsureCore launcher for Windows PowerShell & VS Code.
  Auto-creates .env, verifies Docker Desktop, builds & boots all 8 containers, and verifies health.
#>
$ErrorActionPreference = "Stop"

Write-Host ""
Write-Host "=====================================================" -ForegroundColor DarkGreen
Write-Host "  InsureCore - Digital Insurance Platform Launcher" -ForegroundColor Green
Write-Host "=====================================================" -ForegroundColor DarkGreen

if (-not (Test-Path ".env")) {
  Copy-Item ".env.example" ".env"
  Write-Host "[1/4] Created .env from .env.example (non-colliding ports 3012/4012/8012/5442)" -ForegroundColor Cyan
} else {
  Write-Host "[1/4] Using existing .env configuration" -ForegroundColor Cyan
}

Write-Host "[2/4] Checking Docker Desktop..." -ForegroundColor Cyan
docker info | Out-Null

Write-Host "[3/4] Building & starting all 8 InsureCore services..." -ForegroundColor Cyan
docker compose up -d --build

Write-Host "[4/4] Waiting for API & Web health checks..." -ForegroundColor Cyan
$ready = $false
for ($i = 0; $i -lt 30; $i++) {
  try {
    $h = Invoke-RestMethod -Uri "http://localhost:4012/api/v1/ready" -TimeoutSec 3
    if ($h.status -eq "ready") { $ready = $true; break }
  } catch {
    Start-Sleep -Seconds 2
  }
}

Write-Host ""
if ($ready) {
  Write-Host "InsureCore is READY!" -ForegroundColor Green
} else {
  Write-Host "Containers started - check 'docker compose logs -f api' if still initializing." -ForegroundColor Yellow
}

Write-Host ""
Write-Host "  Web Workbench : http://localhost:3012" -ForegroundColor White
Write-Host "  API & OpenAPI : http://localhost:4012/api/v1/docs" -ForegroundColor White
Write-Host "  FastAPI Docs  : http://localhost:8012/docs" -ForegroundColor White
Write-Host "  Mailpit UI    : http://localhost:8035" -ForegroundColor White
Write-Host "  Silo Console  : http://localhost:9013" -ForegroundColor White
Write-Host ""
Write-Host "  Demo Password : InsureCore2026! (click any role card on login screen)" -ForegroundColor DarkGray
Write-Host "  Run All Tests : .\test-all.ps1" -ForegroundColor DarkGray
Write-Host ""
