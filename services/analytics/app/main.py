from __future__ import annotations

import logging
import os
import time
import uuid
from decimal import Decimal
from typing import Any, Dict, List, Optional

from fastapi import FastAPI, Header, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from app.engine.rules import RULE_REGISTRY, DEFAULT_RULE_VERSION
from app.engine.calculator import (
    PremiumQuoteRequest,
    EndorsementProrationRequest,
    ClaimEligibilityRequest,
    calculate_premium,
    calculate_endorsement_proration,
    evaluate_claim_eligibility,
)
from app.analytics.reporting import SyntheticClaimRecord, build_claims_analytics_report

logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"))
logger = logging.getLogger("insurecore.analytics")

app = FastAPI(
    title="InsureCore Rating, Eligibility & Claims Analytics Service",
    version="1.0.0",
    description="Pure Decimal rating/eligibility engine and advisory claims analytics (no automated underwriting decisions).",
)

INTERNAL_TOKEN = os.getenv("INTERNAL_SERVICE_TOKEN", "")
DATABASE_URL = os.getenv("DATABASE_URL", "")


def _verify_internal_token(x_internal_token: Optional[str]) -> None:
    if INTERNAL_TOKEN and x_internal_token != INTERNAL_TOKEN:
        raise HTTPException(status_code=401, detail="Invalid or missing internal service token")


@app.middleware("http")
async def request_context_middleware(request: Request, call_next):
    request_id = request.headers.get("X-Request-Id", str(uuid.uuid4()))
    start = time.perf_counter()
    try:
        response = await call_next(request)
        duration_ms = round((time.perf_counter() - start) * 1000, 2)
        response.headers["X-Request-Id"] = request_id
        logger.info(
            "method=%s path=%s status=%s duration_ms=%s request_id=%s",
            request.method,
            request.url.path,
            response.status_code,
            duration_ms,
            request_id,
        )
        return response
    except Exception:
        logger.exception("Unhandled error request_id=%s", request_id)
        return JSONResponse(
            status_code=500,
            content={"error": {"code": "INTERNAL_ERROR", "message": "Analytics service error", "requestId": request_id}},
        )


@app.get("/health")
def health() -> Dict[str, Any]:
    return {
        "status": "ok",
        "service": "insurecore-analytics",
        "default_rule_version": DEFAULT_RULE_VERSION,
        "available_rule_versions": sorted(RULE_REGISTRY.keys()),
    }


@app.get("/ready")
def ready() -> Dict[str, Any]:
    return {"status": "ready", "rules_loaded": len(RULE_REGISTRY)}


@app.get("/api/v1/rules")
def list_rules() -> Dict[str, Any]:
    return {
        "default_version": DEFAULT_RULE_VERSION,
        "versions": [
            {
                "version": r.version,
                "effective_from": r.effective_from,
                "description": r.description,
                "policy_fee": str(r.policy_fee),
                "tax_rate": str(r.tax_rate),
                "territories": sorted(r.territory_multipliers.keys()),
            }
            for r in RULE_REGISTRY.values()
        ],
    }


@app.post("/api/v1/engine/quote")
def compute_quote(
    payload: PremiumQuoteRequest,
    x_internal_token: Optional[str] = Header(default=None),
) -> Dict[str, Any]:
    _verify_internal_token(x_internal_token)
    try:
        result = calculate_premium(payload)
        return {"data": result.model_dump(mode="json")}
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))


@app.post("/api/v1/engine/prorate")
def compute_proration(
    payload: EndorsementProrationRequest,
    x_internal_token: Optional[str] = Header(default=None),
) -> Dict[str, Any]:
    _verify_internal_token(x_internal_token)
    try:
        return {"data": calculate_endorsement_proration(payload)}
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))


@app.post("/api/v1/engine/eligibility")
def check_claim_eligibility(
    payload: ClaimEligibilityRequest,
    x_internal_token: Optional[str] = Header(default=None),
) -> Dict[str, Any]:
    _verify_internal_token(x_internal_token)
    try:
        result = evaluate_claim_eligibility(payload)
        return {"data": result.model_dump(mode="json")}
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))


class AnalyticsPayload(BaseModel):
    claims: List[SyntheticClaimRecord]
    sla_hours: float = 72.0


@app.post("/api/v1/analytics/claims-report")
def generate_claims_report(
    payload: AnalyticsPayload,
    x_internal_token: Optional[str] = Header(default=None),
) -> Dict[str, Any]:
    _verify_internal_token(x_internal_token)
    report = build_claims_analytics_report(payload.claims, sla_hours=payload.sla_hours)
    return {"data": report}


@app.get("/api/v1/analytics/live-summary")
def live_database_analytics(
    sla_hours: float = 72.0,
    x_internal_token: Optional[str] = Header(default=None),
) -> Dict[str, Any]:
    _verify_internal_token(x_internal_token)
    if not DATABASE_URL:
        raise HTTPException(status_code=503, detail="DATABASE_URL is not configured")

    import psycopg
    from psycopg.rows import dict_row

    query = """
        SELECT
            c.id::text AS claim_id,
            c.claim_number,
            c.policy_id::text AS policy_id,
            c.policyholder_id::text AS policyholder_id,
            pr.line_of_business,
            c.status,
            c.claimed_amount,
            c.approved_amount,
            p.coverage_limit,
            p.annual_premium,
            p.effective_date AS policy_effective_date,
            c.incident_date,
            c.submitted_at,
            c.decided_at
        FROM claims c
        JOIN policies p ON p.id = c.policy_id
        JOIN products pr ON pr.id = p.product_id
        ORDER BY c.submitted_at DESC
    """
    records: List[SyntheticClaimRecord] = []
    with psycopg.connect(DATABASE_URL, row_factory=dict_row) as conn:
        with conn.cursor() as cur:
            cur.execute(query)
            for row in cur.fetchall():
                records.append(
                    SyntheticClaimRecord(
                        claim_id=row["claim_id"],
                        claim_number=row["claim_number"],
                        policy_id=row["policy_id"],
                        policyholder_id=row["policyholder_id"],
                        line_of_business=row["line_of_business"],
                        status=row["status"],
                        claimed_amount=Decimal(str(row["claimed_amount"])),
                        approved_amount=Decimal(str(row["approved_amount"])) if row["approved_amount"] is not None else None,
                        coverage_limit=Decimal(str(row["coverage_limit"])),
                        annual_premium=Decimal(str(row["annual_premium"])),
                        policy_effective_date=row["policy_effective_date"],
                        incident_date=row["incident_date"],
                        submitted_at=row["submitted_at"],
                        decided_at=row["decided_at"],
                    )
                )

    report = build_claims_analytics_report(records, sla_hours=sla_hours)
    return {"data": report}
