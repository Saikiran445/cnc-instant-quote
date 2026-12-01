"""
Pydantic v2 request / response schemas.
All monetary values in responses are plain floats (rounded to 2 dp server-side).
"""
from __future__ import annotations
from datetime import date
from pydantic import BaseModel, Field, field_validator


# ---------------------------------------------------------------------------
# Request
# ---------------------------------------------------------------------------
class DimensionsMm(BaseModel):
    length: float = Field(..., gt=0, allow_inf_nan=False, description="Length in mm (must be > 0)")
    width:  float = Field(..., gt=0, allow_inf_nan=False, description="Width in mm (must be > 0)")
    height: float = Field(..., gt=0, allow_inf_nan=False, description="Height in mm (must be > 0)")


class QuoteRequest(BaseModel):
    material: str = Field(..., min_length=1, description="Material code from catalogue")
    quantity: int = Field(..., ge=1, description="Number of parts (>= 1)")
    dimensions_mm: DimensionsMm = Field(..., alias="dimensionsMm")

    model_config = {
        "populate_by_name": True,
        "json_schema_extra": {
            "example": {
                "material": "aluminium-6061",
                "quantity": 25,
                "dimensionsMm": {"length": 50, "width": 40, "height": 20},
            }
        },
    }

    @field_validator("quantity", mode="before")
    @classmethod
    def reject_bool_or_fractional_quantity(cls, v):
        if isinstance(v, bool):
            raise ValueError("Quantity must be an integer, not a boolean.")
        if isinstance(v, float) and not v.is_integer():
            raise ValueError("Quantity must be a whole number.")
        return v


# ---------------------------------------------------------------------------
# Response — catalogue
# ---------------------------------------------------------------------------
class MaterialOut(BaseModel):
    code: str
    label: str
    cost_per_cm3: float = Field(..., alias="costPerCm3")

    model_config = {"populate_by_name": True}


class LeadTimeOut(BaseModel):
    option: str
    label: str
    multiplier: float
    delivery_days: int = Field(..., alias="deliveryDays")

    model_config = {"populate_by_name": True}


class MaxSizeMmOut(BaseModel):
    length: int
    width: int
    height: int


class DiscountTierOut(BaseModel):
    min_quantity: int = Field(..., alias="minQuantity")
    discount_pct: int = Field(..., alias="discountPct")

    model_config = {"populate_by_name": True}


class CatalogueResponse(BaseModel):
    materials: list[MaterialOut]
    lead_times: list[LeadTimeOut] = Field(..., alias="leadTimes")
    max_size_mm: MaxSizeMmOut = Field(..., alias="maxSizeMm")
    discount_tiers: list[DiscountTierOut] = Field(..., alias="discountTiers")

    model_config = {"populate_by_name": True}


# ---------------------------------------------------------------------------
# Response — quote
# ---------------------------------------------------------------------------
class Breakdown(BaseModel):
    volume_cm3:               float = Field(..., alias="volumeCm3")
    per_part_material_cost:   float = Field(..., alias="perPartMaterialCost")
    machining_cost_per_part:  float = Field(..., alias="machiningCostPerPart")
    raw_per_part_cost:        float = Field(..., alias="rawPerPartCost")
    raw_parts_cost:           float = Field(..., alias="rawPartsCost")
    quantity_discount_pct:    int   = Field(..., alias="quantityDiscountPct")
    discount_amount:          float = Field(..., alias="discountAmount")
    discounted_per_part_cost: float = Field(..., alias="discountedPerPartCost")
    parts_cost:               float = Field(..., alias="partsCost")
    setup_fee:                float = Field(..., alias="setupFee")
    subtotal:                 float
    lead_time_multiplier:     float = Field(..., alias="leadTimeMultiplier")
    total:                    float
    unit_price:               float = Field(..., alias="unitPrice")

    model_config = {"populate_by_name": True}


class LeadTimeResult(BaseModel):
    lead_time:     str  = Field(..., alias="leadTime")
    label:         str
    delivery_days: int  = Field(..., alias="deliveryDays")
    delivery_date: date = Field(..., alias="deliveryDate")
    multiplier:    float
    breakdown:     Breakdown

    model_config = {"populate_by_name": True}


class PriceBreakNudge(BaseModel):
    target_quantity:          int   = Field(..., alias="targetQuantity")
    additional_units:         int   = Field(..., alias="additionalUnits")
    next_discount_pct:        int   = Field(..., alias="nextDiscountPct")
    discounted_per_part_cost: float = Field(..., alias="discountedPerPartCost")
    standard_unit_price:      float = Field(..., alias="standardUnitPrice")

    model_config = {"populate_by_name": True}


class QuoteResponse(BaseModel):
    results: list[LeadTimeResult]
    price_break_nudge: PriceBreakNudge | None = Field(None, alias="priceBreakNudge")

    model_config = {"populate_by_name": True}


# ---------------------------------------------------------------------------
# Error response
# ---------------------------------------------------------------------------
class FieldError(BaseModel):
    field:   str
    message: str


class ErrorResponse(BaseModel):
    errors: list[FieldError]
