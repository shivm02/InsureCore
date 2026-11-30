# Assessment 10 — Git Change Governance

## Scope & Implementation Location
- **Code / Artifacts:** `.github/CODEOWNERS & scripts/check-governance.mjs`
- **Technologies:** CODEOWNERS, PR/Rule-Change templates, automated governance validator

## Design & Engineering Decisions
Enforces review gates on rating rules & SQL migrations, sequential migration numbering, explicit semver rule versions, and zero float() in rules.

## Verification & Execution
```bash
node scripts/check-governance.mjs
```
