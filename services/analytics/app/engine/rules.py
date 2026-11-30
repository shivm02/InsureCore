from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal
from typing import Dict, FrozenSet


@dataclass(frozen=True)
class RatingRuleSet:
    version: str
    effective_from: str
    description: str
    base_rate_by_lob: Dict[str, Decimal]
    coverage_rate_per_1000: Dict[str, Decimal]
    risk_tier_multipliers: Dict[str, Decimal]
    territory_multipliers: Dict[str, Decimal]
    deductible_credits: Dict[str, Decimal]
    referral_coverage_threshold: Dict[str, Decimal]
    referral_risk_tiers: FrozenSet[str]
    policy_fee: Decimal
    tax_rate: Decimal


RULE_REGISTRY: Dict[str, RatingRuleSet] = {
    "v1.0.0": RatingRuleSet(
        version="v1.0.0",
        effective_from="2025-01-01",
        description="Initial cohort baseline rating table",
        base_rate_by_lob={
            "AUTO": Decimal("1050.00"),
            "PROPERTY": Decimal("1350.00"),
            "CYBER": Decimal("2400.00"),
            "HEALTH": Decimal("1750.00"),
        },
        coverage_rate_per_1000={
            "AUTO": Decimal("2.10"),
            "PROPERTY": Decimal("1.45"),
            "CYBER": Decimal("3.20"),
            "HEALTH": Decimal("1.90"),
        },
        risk_tier_multipliers={
            "PREFERRED": Decimal("0.85"),
            "STANDARD": Decimal("1.00"),
            "SUBSTANDARD": Decimal("1.25"),
            "HIGH_RISK": Decimal("1.60"),
        },
        territory_multipliers={
            "US-NE": Decimal("1.12"),
            "US-MW": Decimal("0.96"),
            "US-SO": Decimal("1.08"),
            "US-WE": Decimal("1.15"),
            "IN-KA": Decimal("0.92"),
            "UK-LDN": Decimal("1.18"),
        },
        deductible_credits={
            "250": Decimal("0.00"),
            "500": Decimal("0.04"),
            "1000": Decimal("0.08"),
            "2500": Decimal("0.14"),
            "5000": Decimal("0.20"),
        },
        referral_coverage_threshold={
            "AUTO": Decimal("300000.00"),
            "PROPERTY": Decimal("1500000.00"),
            "CYBER": Decimal("2000000.00"),
            "HEALTH": Decimal("750000.00"),
        },
        referral_risk_tiers=frozenset({"HIGH_RISK"}),
        policy_fee=Decimal("45.00"),
        tax_rate=Decimal("0.05"),
    ),
    "v2.0.0": RatingRuleSet(
        version="v2.0.0",
        effective_from="2026-01-01",
        description="2026 inflation-adjusted base rates and expanded cyber severity factor",
        base_rate_by_lob={
            "AUTO": Decimal("1100.00"),
            "PROPERTY": Decimal("1440.00"),
            "CYBER": Decimal("2600.00"),
            "HEALTH": Decimal("1850.00"),
        },
        coverage_rate_per_1000={
            "AUTO": Decimal("2.25"),
            "PROPERTY": Decimal("1.55"),
            "CYBER": Decimal("3.50"),
            "HEALTH": Decimal("2.05"),
        },
        risk_tier_multipliers={
            "PREFERRED": Decimal("0.84"),
            "STANDARD": Decimal("1.00"),
            "SUBSTANDARD": Decimal("1.30"),
            "HIGH_RISK": Decimal("1.68"),
        },
        territory_multipliers={
            "US-NE": Decimal("1.14"),
            "US-MW": Decimal("0.97"),
            "US-SO": Decimal("1.10"),
            "US-WE": Decimal("1.18"),
            "IN-KA": Decimal("0.94"),
            "UK-LDN": Decimal("1.20"),
        },
        deductible_credits={
            "250": Decimal("0.00"),
            "500": Decimal("0.045"),
            "1000": Decimal("0.09"),
            "2500": Decimal("0.15"),
            "5000": Decimal("0.22"),
        },
        referral_coverage_threshold={
            "AUTO": Decimal("250000.00"),
            "PROPERTY": Decimal("1250000.00"),
            "CYBER": Decimal("1500000.00"),
            "HEALTH": Decimal("600000.00"),
        },
        referral_risk_tiers=frozenset({"HIGH_RISK"}),
        policy_fee=Decimal("50.00"),
        tax_rate=Decimal("0.055"),
    ),
    "v2.1.0": RatingRuleSet(
        version="v2.1.0",
        effective_from="2026-07-01",
        description="Current active actuarial rule version with calibrated deductible credits and territory indices",
        base_rate_by_lob={
            "AUTO": Decimal("1120.00"),
            "PROPERTY": Decimal("1480.00"),
            "CYBER": Decimal("2650.00"),
            "HEALTH": Decimal("1890.00"),
        },
        coverage_rate_per_1000={
            "AUTO": Decimal("2.30"),
            "PROPERTY": Decimal("1.60"),
            "CYBER": Decimal("3.65"),
            "HEALTH": Decimal("2.10"),
        },
        risk_tier_multipliers={
            "PREFERRED": Decimal("0.82"),
            "STANDARD": Decimal("1.00"),
            "SUBSTANDARD": Decimal("1.32"),
            "HIGH_RISK": Decimal("1.72"),
        },
        territory_multipliers={
            "US-NE": Decimal("1.15"),
            "US-MW": Decimal("0.98"),
            "US-SO": Decimal("1.11"),
            "US-WE": Decimal("1.19"),
            "IN-KA": Decimal("0.95"),
            "UK-LDN": Decimal("1.21"),
        },
        deductible_credits={
            "250": Decimal("0.00"),
            "500": Decimal("0.05"),
            "1000": Decimal("0.10"),
            "2500": Decimal("0.16"),
            "5000": Decimal("0.23"),
        },
        referral_coverage_threshold={
            "AUTO": Decimal("250000.00"),
            "PROPERTY": Decimal("1250000.00"),
            "CYBER": Decimal("1500000.00"),
            "HEALTH": Decimal("600000.00"),
        },
        referral_risk_tiers=frozenset({"HIGH_RISK", "SUBSTANDARD"}),
        policy_fee=Decimal("50.00"),
        tax_rate=Decimal("0.06"),
    ),
}

DEFAULT_RULE_VERSION = "v2.1.0"


def get_rule_set(version: str | None = None) -> RatingRuleSet:
    target = version or DEFAULT_RULE_VERSION
    if target not in RULE_REGISTRY:
        raise ValueError(f"Unsupported rating rule version: {target}. Available: {sorted(RULE_REGISTRY.keys())}")
    return RULE_REGISTRY[target]
