# Assessment 09 — Docker Insurance Stack

## Scope & Implementation Location
- **Code / Artifacts:** `docker-compose.yml & Dockerfiles`
- **Technologies:** 8 healthchecked containers (web, api, analytics, worker, postgres, redis, silo, mailpit)

## Design & Engineering Decisions
Reproducible non-root multi-stage container builds with isolated networks, non-colliding host ports, and zero secrets in VCS.

## Verification & Execution
```bash
docker compose config && docker compose up -d --build
```
