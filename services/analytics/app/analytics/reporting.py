from __future__ import annotations

from collections import defaultdict
from datetime import date, datetime
from decimal import Decimal, ROUND_HALF_UP
from statistics import median
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field

CENT = Decimal("0.01")


def _q2(val: Decimal) -> Decimal:
    return val.quantize(CENT, rounding=ROUND_HALF_UP)


class SyntheticClaimRecord(BaseModel):
    claim_id: str
    claim_number: str
    policy_id: str
    policyholder_id: str
    line_of_business: str
    status: str
    claimed_amount: Decimal = Field(..., gt=Decimal("0"))
    approved_amount: Optional[Decimal] = None
    coverage_limit: Decimal = Field(..., gt=Decimal("0"))
    annual_premium: Decimal = Field(..., gt=Decimal("0"))
    policy_effective_date: date
    incident_date: date
    submitted_at: datetime
    decided_at: Optional[datetime] = None


def _percentile(sorted_vals: List[float], pct: float) -> float:
    if not sorted_vals:
        return 0.0
    if len(sorted_vals) == 1:
        return round(sorted_vals[0], 2)
    k = (len(sorted_vals) - 1) * pct
    f = int(k)
    c = min(f + 1, len(sorted_vals) - 1)
    if f == c:
        return round(sorted_vals[f], 2)
    return round(sorted_vals[f] + (sorted_vals[c] - sorted_vals[f]) * (k - f), 2)


def build_claims_analytics_report(
    claims: List[SyntheticClaimRecord],
    sla_hours: float = 72.0,
) -> Dict[str, Any]:
    by_status: Dict[str, int] = defaultdict(int)
    by_lob: Dict[str, Dict[str, Any]] = {}
    by_month: Dict[str, Dict[str, Any]] = {}
    turnaround_hours: List[float] = []
    claimant_counts: Dict[str, int] = defaultdict(int)
    amounts_by_lob: Dict[str, List[float]] = defaultdict(list)

    total_claimed = Decimal("0.00")
    total_approved = Decimal("0.00")
    unique_policy_premiums: Dict[str, Decimal] = {}

    for c in claims:
        by_status[c.status] += 1
        claimant_counts[c.policyholder_id] += 1
        amounts_by_lob[c.line_of_business].append(float(c.claimed_amount))
        total_claimed += c.claimed_amount
        if c.approved_amount is not None:
            total_approved += c.approved_amount
        unique_policy_premiums[c.policy_id] = c.annual_premium

        lob_entry = by_lob.setdefault(
            c.line_of_business,
            {"line_of_business": c.line_of_business, "claim_count": 0, "total_claimed": Decimal("0.00"), "total_approved": Decimal("0.00")},
        )
        lob_entry["claim_count"] += 1
        lob_entry["total_claimed"] += c.claimed_amount
        if c.approved_amount is not None:
            lob_entry["total_approved"] += c.approved_amount

        month_key = c.submitted_at.strftime("%Y-%m")
        m_entry = by_month.setdefault(
            month_key,
            {"month": month_key, "claim_count": 0, "total_claimed": Decimal("0.00")},
        )
        m_entry["claim_count"] += 1
        m_entry["total_claimed"] += c.claimed_amount

        if c.decided_at is not None and c.decided_at >= c.submitted_at:
            hours = (c.decided_at - c.submitted_at).total_seconds() / 3600.0
            turnaround_hours.append(hours)

    turnaround_sorted = sorted(turnaround_hours)
    sla_breaches = sum(1 for h in turnaround_sorted if h > sla_hours)
    processing_metrics = {
        "decided_count": len(turnaround_sorted),
        "mean_hours": round(sum(turnaround_sorted) / len(turnaround_sorted), 2) if turnaround_sorted else 0.0,
        "median_hours": round(float(median(turnaround_sorted)), 2) if turnaround_sorted else 0.0,
        "p90_hours": _percentile(turnaround_sorted, 0.90),
        "p95_hours": _percentile(turnaround_sorted, 0.95),
        "sla_target_hours": sla_hours,
        "sla_breach_count": sla_breaches,
        "sla_compliance_pct": round(((len(turnaround_sorted) - sla_breaches) / len(turnaround_sorted)) * 100.0, 2)
        if turnaround_sorted
        else 100.0,
    }

    anomalies: List[Dict[str, Any]] = []
    lob_medians: Dict[str, float] = {lob: float(median(vals)) for lob, vals in amounts_by_lob.items() if vals}
    lob_mads: Dict[str, float] = {}
    for lob, vals in amounts_by_lob.items():
        med = lob_medians[lob]
        deviations = [abs(v - med) for v in vals]
        lob_mads[lob] = float(median(deviations)) if deviations else 0.0

    for c in claims:
        flags: List[str] = []
        severity = "LOW"

        days_since_inception = (c.incident_date - c.policy_effective_date).days
        if 0 <= days_since_inception <= 14:
            flags.append(f"EARLY_LOSS_INCEPTION: Incident occurred {days_since_inception} days after policy effective date")
            severity = "MEDIUM"

        limit_ratio = c.claimed_amount / c.coverage_limit
        if limit_ratio >= Decimal("0.90"):
            flags.append(f"NEAR_COVERAGE_LIMIT: Claim is {_q2(limit_ratio * Decimal('100'))}% of policy coverage cap")
            severity = "HIGH"

        med = lob_medians.get(c.line_of_business, 0.0)
        mad = lob_mads.get(c.line_of_business, 0.0)
        if mad > 0:
            mod_z = 0.6745 * (float(c.claimed_amount) - med) / mad
            if mod_z >= 3.5:
                flags.append(f"AMOUNT_OUTLIER: Modified Z-score {round(mod_z, 2)} exceeds 3.5 threshold for {c.line_of_business}")
                severity = "HIGH"
        elif med > 0 and float(c.claimed_amount) >= med * 3.0 and len(amounts_by_lob[c.line_of_business]) >= 3:
            flags.append(f"AMOUNT_OUTLIER: Claimed amount is >=3x median for {c.line_of_business}")
            severity = "HIGH"

        if claimant_counts[c.policyholder_id] >= 3:
            flags.append(f"REPEAT_CLAIMANT_FREQUENCY: Policyholder has {claimant_counts[c.policyholder_id]} claims on file")
            if severity == "LOW":
                severity = "MEDIUM"

        if flags:
            anomalies.append({
                "claim_id": c.claim_id,
                "claim_number": c.claim_number,
                "line_of_business": c.line_of_business,
                "claimed_amount": str(_q2(c.claimed_amount)),
                "severity": severity,
                "indicators": flags,
                "advisory_only": True,
                "recommended_action": "HUMAN_CLAIMS_OFFICER_REVIEW",
            })

    total_earned_premium = sum(unique_policy_premiums.values(), Decimal("0.00"))
    loss_ratio_pct = (
        _q2((total_approved / total_earned_premium) * Decimal("100"))
        if total_earned_premium > Decimal("0.00")
        else Decimal("0.00")
    )

    return {
        "governance": {
            "automated_decision_prohibited": True,
            "human_review_required": True,
            "notice": "Advisory analytics from synthetic data only. Do not use for automated underwriting or claim denials.",
        },
        "summary": {
            "total_claims": len(claims),
            "total_claimed_amount": str(_q2(total_claimed)),
            "total_approved_amount": str(_q2(total_approved)),
            "total_policy_premium_base": str(_q2(total_earned_premium)),
            "observed_loss_ratio_pct": str(loss_ratio_pct),
            "anomaly_flagged_count": len(anomalies),
        },
        "volume_by_status": dict(by_status),
        "volume_by_lob": [
            {
                "line_of_business": v["line_of_business"],
                "claim_count": v["claim_count"],
                "total_claimed": str(_q2(v["total_claimed"])),
                "total_approved": str(_q2(v["total_approved"])),
            }
            for v in sorted(by_lob.values(), key=lambda x: x["line_of_business"])
        ],
        "monthly_trend": [
            {
                "month": v["month"],
                "claim_count": v["claim_count"],
                "total_claimed": str(_q2(v["total_claimed"])),
            }
            for v in sorted(by_month.values(), key=lambda x: x["month"])
        ],
        "processing_time": processing_metrics,
        "anomaly_indicators": sorted(
            anomalies,
            key=lambda a: {"HIGH": 0, "MEDIUM": 1, "LOW": 2}[a["severity"]],
        ),
    }
