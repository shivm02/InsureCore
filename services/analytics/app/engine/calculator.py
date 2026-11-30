from __future__ import annotations

from datetime import date, timedelta
from decimal import Decimal, ROUND_HALF_UP
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field, field_validator, model_validator

from app.engine.rules import get_rule_set, DEFAULT_RULE_VERSION

CENT = Decimal("0.01")


def q2(value: Decimal) -> Decimal:
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


class PremiumQuoteRequest(BaseModel):
    line_of_business: str = Field(..., pattern="^(AUTO|PROPERTY|CYBER|HEALTH)$")
    coverage_limit: Decimal = Field(..., gt=Decimal("0"))
    deductible: Decimal = Field(..., ge=Decimal("0"))
    risk_tier: str = Field(..., pattern="^(PREFERRED|STANDARD|SUBSTANDARD|HIGH_RISK)$")
    territory_code: str = Field(..., min_length=2, max_length=16)
    effective_date: date
    expiration_date: date
    rule_version: str = Field(default=DEFAULT_RULE_VERSION)
    prior_claims_count: int = Field(default=0, ge=0, le=20)
    custom_base_rate: Optional[Decimal] = Field(default=None, gt=Decimal("0"))

    @model_validator(mode="after")
    def validate_dates_and_deductible(self) -> "PremiumQuoteRequest":
        if self.expiration_date <= self.effective_date:
            raise ValueError("expiration_date must be strictly after effective_date")
        if self.deductible >= self.coverage_limit:
            raise ValueError("deductible must be strictly less than coverage_limit")
        return self


class PremiumBreakdown(BaseModel):
    rule_version: str
    line_of_business: str
    term_days: int
    base_rate: Decimal
    coverage_charge: Decimal
    risk_tier_multiplier: Decimal
    territory_multiplier: Decimal
    claims_surcharge_factor: Decimal
    deductible_credit_rate: Decimal
    deductible_credit_amount: Decimal
    subtotal_before_fees: Decimal
    term_proration_factor: Decimal
    prorated_subtotal: Decimal
    policy_fee: Decimal
    tax_amount: Decimal
    total_premium: Decimal
    monthly_installment: Decimal
    requires_underwriting_referral: bool
    referral_reasons: List[str]


def _resolve_deductible_credit(deductible: Decimal, table: Dict[str, Decimal]) -> Decimal:
    best_credit = Decimal("0.00")
    for threshold_str, credit in sorted(table.items(), key=lambda kv: Decimal(kv[0])):
        if deductible >= Decimal(threshold_str):
            best_credit = credit
    return best_credit


def calculate_premium(req: PremiumQuoteRequest) -> PremiumBreakdown:
    rules = get_rule_set(req.rule_version)
    lob = req.line_of_business

    if req.territory_code not in rules.territory_multipliers:
        raise ValueError(
            f"Unknown territory_code '{req.territory_code}' for rule {rules.version}. "
            f"Valid: {sorted(rules.territory_multipliers.keys())}"
        )

    base_rate = req.custom_base_rate if req.custom_base_rate is not None else rules.base_rate_by_lob[lob]
    coverage_units = req.coverage_limit / Decimal("1000")
    coverage_charge = q2(coverage_units * rules.coverage_rate_per_1000[lob])

    risk_mult = rules.risk_tier_multipliers[req.risk_tier]
    terr_mult = rules.territory_multipliers[req.territory_code]
    claims_surcharge = Decimal("1.00") + (Decimal("0.08") * Decimal(req.prior_claims_count))

    gross_annual = (base_rate + coverage_charge) * risk_mult * terr_mult * claims_surcharge
    ded_credit_rate = _resolve_deductible_credit(req.deductible, rules.deductible_credits)
    ded_credit_amount = q2(gross_annual * ded_credit_rate)
    subtotal_annual = q2(gross_annual - ded_credit_amount)

    term_days = (req.expiration_date - req.effective_date).days
    term_factor = (Decimal(term_days) / Decimal("365")).quantize(Decimal("0.0001"), rounding=ROUND_HALF_UP)
    prorated_subtotal = q2(subtotal_annual * term_factor)

    taxable = prorated_subtotal + rules.policy_fee
    tax_amount = q2(taxable * rules.tax_rate)
    total_premium = q2(taxable + tax_amount)
    monthly_installment = q2(total_premium / Decimal("12"))

    referral_reasons: List[str] = []
    if req.risk_tier in rules.referral_risk_tiers:
        referral_reasons.append(f"Risk tier {req.risk_tier} requires underwriter sign-off under {rules.version}")
    if req.coverage_limit > rules.referral_coverage_threshold[lob]:
        referral_reasons.append(
            f"Coverage limit {req.coverage_limit} exceeds auto-bind limit {rules.referral_coverage_threshold[lob]}"
        )
    if req.prior_claims_count >= 2:
        referral_reasons.append(f"Applicant has {req.prior_claims_count} prior claims")

    return PremiumBreakdown(
        rule_version=rules.version,
        line_of_business=lob,
        term_days=term_days,
        base_rate=q2(base_rate),
        coverage_charge=coverage_charge,
        risk_tier_multiplier=risk_mult,
        territory_multiplier=terr_mult,
        claims_surcharge_factor=claims_surcharge,
        deductible_credit_rate=ded_credit_rate,
        deductible_credit_amount=ded_credit_amount,
        subtotal_before_fees=subtotal_annual,
        term_proration_factor=term_factor,
        prorated_subtotal=prorated_subtotal,
        policy_fee=q2(rules.policy_fee),
        tax_amount=tax_amount,
        total_premium=total_premium,
        monthly_installment=monthly_installment,
        requires_underwriting_referral=len(referral_reasons) > 0,
        referral_reasons=referral_reasons,
    )


class EndorsementProrationRequest(BaseModel):
    current_annual_premium: Decimal = Field(..., gt=Decimal("0"))
    new_annual_premium: Decimal = Field(..., gt=Decimal("0"))
    policy_effective_date: date
    policy_expiration_date: date
    endorsement_effective_date: date

    @model_validator(mode="after")
    def validate_window(self) -> "EndorsementProrationRequest":
        if self.policy_expiration_date <= self.policy_effective_date:
            raise ValueError("policy_expiration_date must be after policy_effective_date")
        if not (self.policy_effective_date <= self.endorsement_effective_date < self.policy_expiration_date):
            raise ValueError("endorsement_effective_date must fall within the active policy term")
        return self


def calculate_endorsement_proration(req: EndorsementProrationRequest) -> Dict[str, Any]:
    total_days = (req.policy_expiration_date - req.policy_effective_date).days
    remaining_days = (req.policy_expiration_date - req.endorsement_effective_date).days
    annual_delta = req.new_annual_premium - req.current_annual_premium
    prorated_delta = q2(annual_delta * Decimal(remaining_days) / Decimal(total_days))
    return {
        "total_term_days": total_days,
        "remaining_days": remaining_days,
        "annual_delta": str(q2(annual_delta)),
        "prorated_premium_delta": str(prorated_delta),
    }


class ClaimEligibilityRequest(BaseModel):
    policy_status: str
    effective_date: date
    expiration_date: date
    waiting_period_days: int = Field(default=0, ge=0)
    coverage_limit: Decimal = Field(..., gt=Decimal("0"))
    deductible: Decimal = Field(..., ge=Decimal("0"))
    prior_paid_total: Decimal = Field(default=Decimal("0.00"), ge=Decimal("0"))
    exclusions: List[str] = Field(default_factory=list)
    required_documents: List[str] = Field(default_factory=list)
    uploaded_documents: List[str] = Field(default_factory=list)
    incident_date: date
    incident_category: str
    claimed_amount: Decimal = Field(..., gt=Decimal("0"))
    rule_version: str = Field(default=DEFAULT_RULE_VERSION)

    @field_validator("exclusions", "required_documents", "uploaded_documents")
    @classmethod
    def normalize_upper(cls, v: List[str]) -> List[str]:
        return [item.strip().upper() for item in v if item.strip()]


class ClaimEligibilityResult(BaseModel):
    eligible: bool
    completeness_passed: bool
    rule_version: str
    reasons: List[str]
    missing_documents: List[str]
    remaining_coverage_before_claim: Decimal
    deductible_applied: Decimal
    recommended_payable_amount: Decimal
    capped_by_limit: bool


def evaluate_claim_eligibility(req: ClaimEligibilityRequest) -> ClaimEligibilityResult:
    rules = get_rule_set(req.rule_version)
    reasons: List[str] = []

    if req.policy_status.upper() != "ACTIVE":
        reasons.append(f"Policy status is '{req.policy_status}', must be ACTIVE to cover claim")

    if req.incident_date < req.effective_date:
        reasons.append(f"Incident date {req.incident_date} precedes policy effective date {req.effective_date}")
    elif req.incident_date > req.expiration_date:
        reasons.append(f"Incident date {req.incident_date} is after policy expiration date {req.expiration_date}")

    waiting_end = req.effective_date + timedelta(days=req.waiting_period_days)
    if req.waiting_period_days > 0 and req.incident_date < waiting_end:
        reasons.append(
            f"Incident date {req.incident_date} falls inside {req.waiting_period_days}-day waiting period (ends {waiting_end})"
        )

    cat_upper = req.incident_category.strip().upper()
    if cat_upper in req.exclusions:
        reasons.append(f"Incident category '{cat_upper}' is explicitly excluded by policy contract")

    remaining_coverage = max(Decimal("0.00"), q2(req.coverage_limit - req.prior_paid_total))
    if remaining_coverage <= Decimal("0.00"):
        reasons.append("Policy aggregate coverage limit has been exhausted by prior settlements")

    missing_docs = [doc for doc in req.required_documents if doc not in set(req.uploaded_documents)]
    completeness_passed = len(missing_docs) == 0

    deductible_applied = min(req.deductible, req.claimed_amount)
    net_after_deductible = max(Decimal("0.00"), q2(req.claimed_amount - deductible_applied))
    if net_after_deductible <= Decimal("0.00"):
        reasons.append(
            f"Claimed amount ({q2(req.claimed_amount)}) does not exceed policy deductible ({q2(req.deductible)})"
        )

    capped_by_limit = net_after_deductible > remaining_coverage
    payable = min(net_after_deductible, remaining_coverage) if len(reasons) == 0 else Decimal("0.00")

    return ClaimEligibilityResult(
        eligible=len(reasons) == 0,
        completeness_passed=completeness_passed,
        rule_version=rules.version,
        reasons=reasons,
        missing_documents=missing_docs,
        remaining_coverage_before_claim=remaining_coverage,
        deductible_applied=q2(deductible_applied),
        recommended_payable_amount=q2(payable),
        capped_by_limit=capped_by_limit,
    )
