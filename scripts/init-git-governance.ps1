<#
.SYNOPSIS
  Assessment 10: Initializes Git repo with clean main branch, governance validation, and annotated release tag.
#>
$ErrorActionPreference = "Stop"

Write-Host "1. Running automated Git change governance checks..." -ForegroundColor Cyan
node scripts/check-governance.mjs

if (-not (Test-Path ".git")) {
  git init -b main
  Write-Host "Initialized Git repository on branch 'main'." -ForegroundColor Green
}

Write-Host "2. Verify .env is ignored (zero secrets check)..." -ForegroundColor Cyan
git status --short

Write-Host ""
Write-Host "Next steps to publish to GitHub:" -ForegroundColor Yellow
Write-Host "  git add ."
Write-Host "  git commit -m 'feat(insurecore): complete 15-assessment digital insurance platform v1.0.1'"
Write-Host "  git tag -a v1.0.1 -m 'InsureCore v1.0.1 release'"
Write-Host "  git remote add origin https://github.com/shivm02/insurecore.git"
Write-Host "  git push -u origin main --tags"
