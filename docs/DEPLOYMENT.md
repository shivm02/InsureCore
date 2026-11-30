# InsureCore Production Deployment & Backup/Restore Operations (Assessment 14)

## 1. Network Isolation & HTTPS Termination
- `docker-compose.prod.yml` exposes **only ports 80 and 443** via Nginx (`infra/nginx/nginx.conf`), redirecting all HTTP traffic to TLS 1.2/1.3 HTTPS with HSTS, `X-Frame-Options: DENY`, and rate limiting on `/api/v1/auth/` (`5 req/min`) and `/api/` (`20 req/s`).
- `postgres` and `redis` reside strictly on `insurecore_internal` (`internal: true`) with **zero host port bindings**, preventing public database exposure.
- `COOKIE_SECURE=true` enforces Secure HttpOnly refresh cookies over HTTPS.

## 2. Generating TLS Certificates (Local Staging Drill / Let's Encrypt)
- **Production:** Provision via Certbot / Let's Encrypt and mount `fullchain.pem` and `privkey.pem` into `./infra/nginx/certs/`.
- **Local Staging Drill:** Run `bash infra/scripts/generate-local-certs.sh` to generate a self-signed SAN certificate for `localhost`.

## 3. Encrypted Backups & Automated Restore Drill
- **Linux/macOS:**
  ```bash
  export BACKUP_ENCRYPTION_PASSPHRASE="strong-passphrase-here"
  bash infra/scripts/backup-db.sh
  bash infra/scripts/restore-drill.sh ./backups/insurecore_YYYYMMDDTHHMMSSZ.sql.gz.enc
  ```
- **Windows PowerShell:**
  ```powershell
  $env:BACKUP_ENCRYPTION_PASSPHRASE = "strong-passphrase-here"
  .\infra\scripts\backup-db.ps1
  ```

## 4. Audit & Operational Monitoring
- Express API exposes Prometheus metrics at `GET /api/v1/metrics`.
- Alerting rules in `infra/monitoring/alerts.yml` monitor:
  - `DuplicateSettlementAttemptSpike` (`insurecore_settlement_conflict_total`)
  - `UnauthorizedDocumentAccessSpike` (`insurecore_document_forbidden_total`)
  - `DeadLetterQueueNonEmpty`
  - `HighApiErrorRate` (5xx > 5%)
