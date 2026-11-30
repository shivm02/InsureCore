from __future__ import annotations

import os
from fastapi.testclient import TestClient

os.environ["INTERNAL_SERVICE_TOKEN"] = "test-internal-secret"
import app.main as main_mod  # noqa: E402

main_mod.INTERNAL_TOKEN = "test-internal-secret"
client = TestClient(main_mod.app)
AUTH_HEADERS = {"X-Internal-Token": "test-internal-secret"}


def test_health_ready_and_rules_endpoints():
    h = client.get("/health")
    assert h.status_code == 200
    assert h.json()["status"] == "ok"
    assert "v2.1.0" in h.json()["available_rule_versions"]

    r = client.get("/ready")
    assert r.status_code == 200
    assert r.json()["rules_loaded"] >= 3

    rules = client.get("/api/v1/rules")
    assert rules.status_code == 200
    assert rules.json()["default_version"] == "v2.1.0"


def test_internal_token_guard_rejects_unauthorized_calls():
    res = client.post(
        "/api/v1/engine/quote",
        json={
            "line_of_business": "AUTO",
            "coverage_limit": "100000.00",
            "deductible": "500.00",
            "risk_tier": "STANDARD",
            "territory_code": "US-NE",
            "effective_date": "2026-01-01",
            "expiration_date": "2027-01-01",
        },
    )
    assert res.status_code == 401


def test_quote_prorate_and_eligibility_http_contracts():
    q = client.post(
        "/api/v1/engine/quote",
        headers=AUTH_HEADERS,
        json={
            "line_of_business": "AUTO",
            "coverage_limit": "100000.00",
            "deductible": "500.00",
            "risk_tier": "STANDARD",
            "territory_code": "US-NE",
            "effective_date": "2026-01-01",
            "expiration_date": "2027-01-01",
            "rule_version": "v2.1.0",
        },
    )
    assert q.status_code == 200
    assert q.json()["data"]["total_premium"] == "1616.36"

    p = client.post(
        "/api/v1/engine/prorate",
        headers=AUTH_HEADERS,
        json={
            "current_annual_premium": "1200.00",
            "new_annual_premium": "1930.00",
            "policy_effective_date": "2026-01-01",
            "policy_expiration_date": "2027-01-01",
            "endorsement_effective_date": "2026-07-02",
        },
    )
    assert p.status_code == 200
    assert p.json()["data"]["prorated_premium_delta"] == "366.00"

    e = client.post(
        "/api/v1/engine/eligibility",
        headers=AUTH_HEADERS,
        json={
            "policy_status": "EXPIRED",
            "effective_date": "2025-01-01",
            "expiration_date": "2025-12-31",
            "waiting_period_days": 0,
            "coverage_limit": "75000.00",
            "deductible": "500.00",
            "prior_paid_total": "0.00",
            "exclusions": ["RACING"],
            "required_documents": ["INCIDENT_REPORT"],
            "uploaded_documents": ["INCIDENT_REPORT"],
            "incident_date": "2026-02-01",
            "incident_category": "COLLISION",
            "claimed_amount": "4000.00",
        },
    )
    assert e.status_code == 200
    assert e.json()["data"]["eligible"] is False
    assert e.json()["data"]["recommended_payable_amount"] == "0.00"


def test_claims_analytics_http_report_and_guardrail():
    res = client.post(
        "/api/v1/analytics/claims-report",
        headers=AUTH_HEADERS,
        json={
            "sla_hours": 72.0,
            "claims": [
                {
                    "claim_id": "c1",
                    "claim_number": "CLM-2026-0001",
                    "policy_id": "p1",
                    "policyholder_id": "u1",
                    "line_of_business": "AUTO",
                    "status": "SETTLED",
                    "claimed_amount": "5000.00",
                    "approved_amount": "4500.00",
                    "coverage_limit": "100000.00",
                    "annual_premium": "1600.00",
                    "policy_effective_date": "2026-01-01",
                    "incident_date": "2026-03-01",
                    "submitted_at": "2026-03-02T10:00:00Z",
                    "decided_at": "2026-03-03T10:00:00Z",
                }
            ],
        },
    )
    assert res.status_code == 200
    data = res.json()["data"]
    assert data["governance"]["automated_decision_prohibited"] is True
    assert data["processing_time"]["median_hours"] == 24.0
