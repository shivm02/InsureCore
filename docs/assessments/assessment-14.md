# Assessment 14 — Insurance Deployment

## Scope & Implementation Location
- **Code / Artifacts:** `docker-compose.prod.yml & infra/`
- **Technologies:** Nginx TLS 1.3 HTTPS proxy, internal-only DB, AES-256 backups, restore drill, Prometheus alerts

## Design & Engineering Decisions
Production topology exposing only HTTPS (80/443), private DB network, encrypted backups, automated restore drill, and operational alert rules.

## Verification & Execution
```bash
bash infra/scripts/backup-db.sh && bash infra/scripts/restore-drill.sh <file>
```
