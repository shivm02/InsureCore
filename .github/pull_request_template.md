## Summary & Issue Traceability
- Linked Issue: `Closes #`
- Assessment Reference: `Assessment XX`

## Change Classification
- [ ] Rating / Eligibility Rule Change (requires rule version bump & actuarial review)
- [ ] Database Migration (requires rollback plan & lock-safety check)
- [ ] Claims Workflow / Settlement Logic (requires concurrency & idempotency test)
- [ ] Security / RBAC / Document Access
- [ ] UI / Frontend / Documentation

## Verification Checklist
- [ ] Unit, integration, and failure-path tests added and passing
- [ ] No secrets, PII, or `.env` files committed
- [ ] OpenAPI spec updated if API contract changed
- [ ] Audit logging verified for privileged actions
