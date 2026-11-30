#!/usr/bin/env bash
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-./backups}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT_FILE="${BACKUP_DIR}/insurecore_${TIMESTAMP}.sql.gz.enc"
PASSPHRASE="${BACKUP_ENCRYPTION_PASSPHRASE:?BACKUP_ENCRYPTION_PASSPHRASE must be set}"

mkdir -p "${BACKUP_DIR}"
echo "[InsureCore Backup] Starting encrypted backup to ${OUT_FILE}..."

docker compose exec -T postgres pg_dump \
  -U "${POSTGRES_USER:-insurecore_app}" \
  -d "${POSTGRES_DB:-insurecore}" \
  --format=plain --no-owner --no-privileges \
  | gzip -9 \
  | openssl enc -aes-256-cbc -pbkdf2 -iter 100000 -salt -pass "pass:${PASSPHRASE}" \
  > "${OUT_FILE}"

sha256sum "${OUT_FILE}" > "${OUT_FILE}.sha256"
echo "[InsureCore Backup] Completed: ${OUT_FILE} ($(du -h "${OUT_FILE}" | cut -f1))"
