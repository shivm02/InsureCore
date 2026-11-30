from __future__ import annotations

from datetime import date, datetime, timezone
from decimal import Decimal
import pytest

from app.engine.calculator import (
    PremiumQuoteRequest,
    EndorsementProrationRequest,
    ClaimEligibilityRequest,
    calculate_premium,
    calculate_endorsement_proration,
    evaluate_claim_eligibility,
)
from app.analytics.reporting import SyntheticClaimRecord, build_claims_analytics_report


def test_decimal_premium_exact_and_versioned():
    req_v1 = PremiumQuoteRequest(
        line_of_business="AUTO",
        coverage_limit=Decimal("100000.00"),
        deductible=Decimal("500.00"),
        risk_tier="STANDARD",
        territory_code="US-NE",
        effective_date=date(2026, 1, 1),
        expiration_date=date(2027, 1, 1),
        rule_version="v1.0.0",
    )
    req_v21 = req_v1.model_copy(update={"rule_version": "v2.1.0"})

    res_v1 = calculate_premium(req_v1)
    res_v21 = calculate_premium(req_v21)

    assert isinstance(res_v1.total_premium, Decimal)
    assert isinstance(res_v21.total_premium, Decimal)
    assert res_v1.rule_version == "v1.0.0"
    assert res_v21.rule_version == "v2.1.0"
    assert res_v21.total_premium != res_v1.total_premium
    assert res_v21.requires_underwriting_referral is False


def test_underwriting_referral_triggered_for_high_risk_and_high_limit():
    req = PremiumQuoteRequest(
        line_of_business="CYBER",
        coverage_limit=Decimal("3000000.00"),
        deductible=Decimal("5000.00"),
        risk_tier="HIGH_RISK",
        territory_code="US-WE",
        effective_date=date(2026, 1, 1),
        expiration_date=date(2027, 1, 1),
        rule_version="v2.1.0",
        prior_claims_count=2,
    )
    res = calculate_premium(req)
    assert res.requires_underwriting_referral is True
    assert len(res.referral_reasons) == 3


def test_invalid_inputs_rejected():
    with pytest.raises(ValueError):
        PremiumQuoteRequest(
            line_of_business="AUTO",
            coverage_limit=Decimal("10000.00"),
            deductible=Decimal("10000.00"),
            risk_tier="STANDARD",
            territory_code="US-NE",
            effective_date=date(2026, 1, 1),
            expiration_date=date(2027, 1, 1),
        )
    with pytest.raises(ValueError):
        calculate_premium(
            PremiumQuoteRequest(
                line_of_business="AUTO",
                coverage_limit=Decimal("50000.00"),
                deductible=Decimal("500.00"),
                risk_tier="STANDARD",
                territory_code="INVALID-TERR",
                effective_date=date(2026, 1, 1),
                expiration_date=date(2027, 1, 1),
            )
        )


def test_endorsement_proration_exact_days():
    req = EndorsementProrationRequest(
        current_annual_premium=Decimal("1200.00"),
        new_annual_premium=Decimal("1930.00"),
        policy_effective_date=date(2026, 1, 1),
        policy_expiration_date=date(2027, 1, 1),
        endorsement_effective_date=date(2026, 7, 2),
    )
    out = calculate_endorsement_proration(req)
    assert out["remaining_days"] == 183
    assert out["prorated_premium_delta"] == "366.00"


def test_claim_eligibility_boundaries_and_exclusions():
    base = dict(
        policy_status="ACTIVE",
        effective_date=date(2026, 1, 1),
        expiration_date=date(2026, 12, 31),
        waiting_period_days=15,
        coverage_limit=Decimal("50000.00"),
        deductible=Decimal("1000.00"),
        prior_paid_total=Decimal("10000.00"),
        exclusions=["EARTHQUAKE", "RACING"],
        required_documents=["INCIDENT_REPORT", "PHOTO_EVIDENCE"],
        uploaded_documents=["INCIDENT_REPORT", "PHOTO_EVIDENCE"],
        incident_date=date(2026, 6, 15),
        incident_category="COLLISION",
        claimed_amount=Decimal("45000.00"),
    )

    ok = evaluate_claim_eligibility(ClaimEligibilityRequest(**base))
    assert ok.eligible is True
    assert ok.completeness_passed is True
    assert ok.capped_by_limit is True
    assert ok.recommended_payable_amount == Decimal("40000.00")

    expired = evaluate_claim_eligibility(ClaimEligibilityRequest(**{**base, "incident_date": date(2027, 1, 1)}))
    assert expired.eligible is False
    assert expired.recommended_payable_amount == Decimal("0.00")

    waiting = evaluate_claim_eligibility(ClaimEligibilityRequest(**{**base, "incident_date": date(2026, 1, 10)}))
    assert waiting.eligible is False

    excluded = evaluate_claim_eligibility(ClaimEligibilityRequest(**{**base, "incident_category": "RACING"}))
    assert excluded.eligible is False

    missing_doc = evaluate_claim_eligibility(ClaimEligibilityRequest(**{**base, "uploaded_documents": ["INCIDENT_REPORT"]}))
    assert missing_doc.completeness_passed is False
    assert missing_doc.missing_documents == ["PHOTO_EVIDENCE"]


def test_analytics_report_and_human_review_guardrail():
    claims = [
        SyntheticClaimRecord(
            claim_id="c1",
            claim_number="CLM-2026-0001",
            policy_id="p1",
            policyholder_id="u1",
            line_of_business="AUTO",
            status="SETTLED",
            claimed_amount=Decimal("4500.00"),
            approved_amount=Decimal("4000.00"),
            coverage_limit=Decimal("100000.00"),
            annual_premium=Decimal("1500.00"),
            policy_effective_date=date(2026, 1, 1),
            incident_date=date(2026, 3, 15),
            submitted_at=datetime(2026, 3, 16, 10, 0, tzinfo=timezone.utc),
            decided_at=datetime(2026, 3, 18, 10, 0, tzinfo=timezone.utc),
        ),
        SyntheticClaimRecord(
            claim_id="c2",
            claim_number="CLM-2026-0002",
            policy_id="p2",
            policyholder_id="u2",
            line_of_business="AUTO",
            status="UNDER_REVIEW",
            claimed_amount=Decimal("95000.00"),
            approved_amount=None,
            coverage_limit=Decimal("100000.00"),
            annual_premium=Decimal("1600.00"),
            policy_effective_date=date(2026, 5, 1),
            incident_date=date(2026, 5, 5),
            submitted_at=datetime(2026, 5, 6, 8, 0, tzinfo=timezone.utc),
            decided_at=None,
        ),
    ]
    report = build_claims_analytics_report(claims)
    assert report["governance"]["automated_decision_prohibited"] is True
    assert report["governance"]["human_review_required"] is True
    assert report["summary"]["total_claims"] == 2
    assert report["summary"]["anomaly_flagged_count"] == 1
    assert report["anomaly_indicators"][0]["claim_number"] == "CLM-2026-0002"
    assert report["anomaly_indicators"][0]["severity"] == "HIGH"
