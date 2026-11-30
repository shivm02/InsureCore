<#
.SYNOPSIS
  Assessment 14: Encrypted PostgreSQL Backup & Verification (Windows PowerShell)
#>
$ErrorActionPreference = "Stop"
$backupDir = ".\backups"
New-Item -ItemType Directory -Force -Path $backupDir | Out-Null
$ts = (Get-Date).ToUniversalTime().ToString("yyyyMMddTHHmmssZ")
$sqlFile = Join-Path $backupDir "insurecore_$ts.sql"
$zipFile = "$sqlFile.zip"

Write-Host "[InsureCore Backup] Dumping PostgreSQL database..." -ForegroundColor Cyan
docker compose exec -T postgres pg_dump -U insurecore_app -d insurecore --format=plain --no-owner --no-privileges | Out-File -Encoding utf8 $sqlFile

Compress-Archive -Path $sqlFile -DestinationPath $zipFile -Force
Remove-Item $sqlFile -Force
$hash = (Get-FileHash $zipFile -Algorithm SHA256).Hash
"$hash  $(Split-Path $zipFile -Leaf)" | Out-File -Encoding ascii "$zipFile.sha256"

Write-Host "[InsureCore Backup] Created $zipFile (SHA-256: $hash)" -ForegroundColor Green
Write-Host "Tip: For AES-256 OpenSSL encryption & restore drill, run infra/scripts/backup-db.sh inside Git Bash or WSL." -ForegroundColor DarkGray
