# InsureCore — Digital Insurance Policy, Underwriting & Claims Management Platform (v1.0.1)

**Project 12 | Orion LMS Technical Skills Evaluation Cohort**  
Full-stack, containerized enterprise insurance platform completing all **15 mandatory hands-on assessments** with server-side RBAC/ABAC security, pure `Decimal` actuarial rating rules, immutable PostgreSQL audit history, and mathematically enforced single-payout claim settlements.

> **Responsible Use Notice:** InsureCore uses **synthetic customer/policy data** and **sandbox integrations** (Payment HMAC sandbox, Synthetic KYC mock, Mailpit email & SMS log sandbox, local S3-compatible `pgsty/silo`). Do not process real personal, medical, or financial data.

---

## Easiest Way to Run in VS Code (1 Command)

1. Unzip `insurecore-v1.0.1.zip` and open the `insurecore-v1.0.1` folder in **Visual Studio Code**.
2. Make sure **Docker Desktop** is running.
3. Press **`Ctrl + Shift + B`** (runs the built-in VS Code task `InsureCore: Start Full Stack (Docker)`), **or** run in the VS Code PowerShell terminal:
   ```powershell
   .\start.ps1
   ```
   *(macOS / Linux: `bash ./start.sh`)*

`start.ps1` automatically creates `.env` from `.env.example`, builds and starts all 8 containers on non-colliding ports, runs PostgreSQL migrations + synthetic seed data, waits for readiness, and prints all clickable URLs.

### Run All 15-Assessment Verification Checks in 1 Command
Press **`Ctrl + Shift + P` → `Tasks: Run Test Task`**, or run:
```powershell
.\test-all.ps1
```

---

## Local Endpoints (Non-Colliding Ports)
| Surface | URL |
| --- | --- |
| **InsureCore Web Workbench** | `http://localhost:3012` |
| **Express API & OpenAPI 3.1 Docs** | `http://localhost:4012/api/v1/docs` |
| **FastAPI Rating & Analytics Swagger** | `http://localhost:8012/docs` |
| **Mailpit Email Sandbox UI** | `http://localhost:8035` |
| **Silo S3 Console** | `http://localhost:9013` (`insurecore_silo_key` / `insurecore_silo_secret_change_me`) |

## Synthetic Evaluation Accounts (Password: `InsureCore2026!`)
Click any role card on `http://localhost:3012` to sign in immediately:
- **Policyholder:** `claire.bennett@synthetic.insurecore.test`, `devon.patel@synthetic.insurecore.test`
- **Agent:** `marcus.vance@synthetic.insurecore.test`
- **Underwriter:** `elena.rostova@synthetic.insurecore.test`
- **Claims Officer:** `david.okonkwo@synthetic.insurecore.test`
- **Finance Officer:** `hannah.lin@synthetic.insurecore.test`
- **Admin:** `admin@synthetic.insurecore.test`

## All 15 Mandatory Assessments
Dedicated documentation lives in `docs/assessments/assessment-01.md` through `docs/assessments/assessment-15.md`, with OpenAPI 3.1 (`docs/openapi.yaml`), Postman v2.1 (`docs/postman/insurecore.postman_collection.json`), Deployment & Encrypted Backup guide (`docs/DEPLOYMENT.md`), and Incident Runbooks (`docs/incidents/INCIDENT_RUNBOOKS.md`).
