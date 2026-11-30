from __future__ import annotations

import pathlib
import sys
import time
from datetime import date
from decimal import Decimal

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))

from app.engine.calculator import (
    PremiumQuoteRequest,
    ClaimEligibilityRequest,
    calculate_premium,
    evaluate_claim_eligibility,
)


def main() -> None:
    quote_req = PremiumQuoteRequest(
        line_of_business="AUTO",
        coverage_limit=Decimal("100000.00"),
        deductible=Decimal("1000.00"),
        risk_tier="STANDARD",
        territory_code="US-NE",
        effective_date=date(2026, 1, 1),
        expiration_date=date(2027, 1, 1),
        rule_version="v2.1.0",
        prior_claims_count=1,
    )

    first = calculate_premium(quote_req)
    iterations = 2000
    t0 = time.perf_counter()
    for _ in range(iterations):
        res = calculate_premium(quote_req)
        assert res.total_premium == first.total_premium, "Determinism violation!"
    quote_ms = (time.perf_counter() - t0) * 1000

    elig_req = ClaimEligibilityRequest(
        policy_status="ACTIVE",
        effective_date=date(2026, 1, 1),
        expiration_date=date(2027, 1, 1),
        waiting_period_days=15,
        coverage_limit=Decimal("250000.00"),
        deductible=Decimal("1000.00"),
        prior_paid_total=Decimal("12500.00"),
        exclusions=["EARTHQUAKE", "INTENTIONAL_DAMAGE"],
        required_documents=["INCIDENT_REPORT", "PHOTO_EVIDENCE"],
        uploaded_documents=["INCIDENT_REPORT", "PHOTO_EVIDENCE"],
        incident_date=date(2026, 4, 10),
        incident_category="WINDSTORM",
        claimed_amount=Decimal("18450.75"),
        rule_version="v2.1.0",
    )

    t1 = time.perf_counter()
    for _ in range(iterations):
        e = evaluate_claim_eligibility(elig_req)
        assert e.eligible is True
        assert e.recommended_payable_amount == Decimal("17450.75")
    elig_ms = (time.perf_counter() - t1) * 1000

    print("=== InsureCore Rating & Eligibility Engine Benchmark ===")
    print(f"Rule version:            {first.rule_version}")
    print(f"Sample total premium:    ${first.total_premium}")
    print(f"Quote throughput:        {iterations} runs in {quote_ms:.2f}ms ({quote_ms/iterations:.4f} ms/op)")
    print(f"Eligibility throughput:  {iterations} runs in {elig_ms:.2f}ms ({elig_ms/iterations:.4f} ms/op)")
    print("Determinism & Decimal precision check: PASSED")


if __name__ == "__main__":
    main()
