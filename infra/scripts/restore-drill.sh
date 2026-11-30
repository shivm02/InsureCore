#!/usr/bin/env bash
set -euo pipefail

BACKUP_FILE="${1:?Usage: ./infra/scripts/restore-drill.sh <path/to/backup.sql.gz.enc>}"
PASSPHRASE="${BACKUP_ENCRYPTION_PASSPHRASE:?BACKUP_ENCRYPTION_PASSPHRASE must be set}"
DRILL_DB="insurecore_restore_drill_$(date -u +%Y%m%d%H%M%S)"
PG_USER="${POSTGRES_USER:-insurecore_app}"

echo "[Restore Drill] Verifying SHA-256 integrity..."
sha256sum -c "${BACKUP_FILE}.sha256"

echo "[Restore Drill] Creating temporary database ${DRILL_DB}..."
docker compose exec -T postgres psql -U "${PG_USER}" -d postgres -c "CREATE DATABASE ${DRILL_DB};"

trap 'docker compose exec -T postgres psql -U "${PG_USER}" -d postgres -c "DROP DATABASE IF EXISTS ${DRILL_DB};" >/dev/null 2>&1 || true' EXIT

echo "[Restore Drill] Decrypting & restoring dump..."
openssl enc -d -aes-256-cbc -pbkdf2 -iter 100000 -pass "pass:${PASSPHRASE}" -in "${BACKUP_FILE}" \
  | gunzip \
  | docker compose exec -T postgres psql -U "${PG_USER}" -d "${DRILL_DB}" -v ON_ERROR_STOP=1 >/dev/null

echo "[Restore Drill] Verifying restored row counts..."
docker compose exec -T postgres psql -U "${PG_USER}" -d "${DRILL_DB}" -c "
  SELECT 'users' AS tbl, COUNT(*) FROM users
  UNION ALL SELECT 'policies', COUNT(*) FROM policies
  UNION ALL SELECT 'claims', COUNT(*) FROM claims
  UNION ALL SELECT 'settlements', COUNT(*) FROM settlements
  UNION ALL SELECT 'audit_logs', COUNT(*) FROM audit_logs;
"
echo "[Restore Drill] PASSED."
