"""
FastAPI router — /api/catalogue and /api/quote endpoints.
"""
from __future__ import annotations
from fastapi import APIRouter
from fastapi.responses import JSONResponse

from app.catalogue import MATERIALS, LEAD_TIMES, MAX_SIZE_MM, QUANTITY_DISCOUNT_TIERS
from app.pricing import price_part, validate_dimensions, compute_price_break_nudge
from app.schemas import (
    CatalogueResponse,
    MaterialOut,
    LeadTimeOut,
    MaxSizeMmOut,
    DiscountTierOut,
    QuoteRequest,
    QuoteResponse,
    ErrorResponse,
    FieldError,
)

router = APIRouter(prefix="/api")


# ---------------------------------------------------------------------------
# GET /api/catalogue
# ---------------------------------------------------------------------------
@router.get(
    "/catalogue",
    response_model=CatalogueResponse,
    summary="Returns the full pricing catalogue (materials, lead times, limits, discounts)",
)
def get_catalogue() -> CatalogueResponse:
    materials = [
        MaterialOut.model_validate(
            {"code": m.code, "label": m.label, "costPerCm3": float(m.cost_per_cm3)}
        )
        for m in MATERIALS.values()
    ]
    lead_times = [
        LeadTimeOut.model_validate(
            {
                "option":       lt.option,
                "label":        lt.label,
                "multiplier":   float(lt.multiplier),
                "deliveryDays": lt.delivery_days,
            }
        )
        for lt in LEAD_TIMES
    ]
    discount_tiers = [
        DiscountTierOut.model_validate(
            {"minQuantity": min_qty, "discountPct": int(pct * 100)}
        )
        for min_qty, pct in sorted(QUANTITY_DISCOUNT_TIERS, key=lambda t: t[0])
    ]
    return CatalogueResponse.model_validate(
        {
            "materials": materials,
            "leadTimes": lead_times,
            "maxSizeMm": MaxSizeMmOut(**MAX_SIZE_MM),
            "discountTiers": discount_tiers,
        }
    )


# ---------------------------------------------------------------------------
# POST /api/quote
# ---------------------------------------------------------------------------
@router.post(
    "/quote",
    response_model=QuoteResponse,
    responses={422: {"model": ErrorResponse, "description": "Validation error"}},
    summary="Returns a price breakdown for each lead-time option",
)
def post_quote(body: QuoteRequest):
    errors: list[FieldError] = []

    # Validate material
    if body.material not in MATERIALS:
        errors.append(
            FieldError(
                field="material",
                message=f"Unknown material '{body.material}'. "
                        f"Valid codes: {', '.join(MATERIALS.keys())}.",
            )
        )

    # Validate dimensions against catalogue max sizes
    dim_errors = validate_dimensions(
        body.dimensions_mm.length,
        body.dimensions_mm.width,
        body.dimensions_mm.height,
    )
    for field, msg in dim_errors:
        errors.append(FieldError(field=field, message=msg))

    if errors:
        return JSONResponse(
            status_code=422,
            content=ErrorResponse(errors=errors).model_dump(),
        )

    material = MATERIALS[body.material]
    results = price_part(
        material=material,
        length_mm=body.dimensions_mm.length,
        width_mm=body.dimensions_mm.width,
        height_mm=body.dimensions_mm.height,
        quantity=body.quantity,
    )
    nudge = compute_price_break_nudge(
        material=material,
        length_mm=body.dimensions_mm.length,
        width_mm=body.dimensions_mm.width,
        height_mm=body.dimensions_mm.height,
        quantity=body.quantity,
    )

    return QuoteResponse.model_validate(
        {"results": results, "priceBreakNudge": nudge}
    )
