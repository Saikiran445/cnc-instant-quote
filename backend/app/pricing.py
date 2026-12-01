"""
Pure pricing engine — no I/O, no side-effects.
All intermediate calculations use Decimal to avoid IEEE-754 float issues.
Rounding (ROUND_HALF_UP, 2 dp) is applied only at the output boundary.
"""
from __future__ import annotations
from decimal import Decimal, ROUND_HALF_UP
from datetime import date, timedelta

from app.catalogue import (
    SETUP_FEE,
    MACHINING_COST_PER_PART,
    MAX_SIZE_MM,
    QUANTITY_DISCOUNT_TIERS,
    LEAD_TIMES,
    Material,
)
from app.schemas import Breakdown, LeadTimeResult, PriceBreakNudge


TWO_DP = Decimal("0.01")


def _round(value: Decimal) -> float:
    return float(value.quantize(TWO_DP, rounding=ROUND_HALF_UP))


def get_quantity_discount(quantity: int) -> Decimal:
    """Return the discount fraction for the given quantity."""
    for min_qty, discount in QUANTITY_DISCOUNT_TIERS:
        if quantity >= min_qty:
            return discount
    return Decimal("0")


def validate_dimensions(length: float, width: float, height: float) -> list[tuple[str, str]]:
    """
    Returns a list of (field_path, message) for any dimension constraint violations.
    Empty list means all dimensions are valid.
    """
    errors: list[tuple[str, str]] = []
    if length > MAX_SIZE_MM["length"]:
        errors.append(
            ("dimensionsMm.length", f"Exceeds maximum length of {MAX_SIZE_MM['length']} mm.")
        )
    if width > MAX_SIZE_MM["width"]:
        errors.append(
            ("dimensionsMm.width", f"Exceeds maximum width of {MAX_SIZE_MM['width']} mm.")
        )
    if height > MAX_SIZE_MM["height"]:
        errors.append(
            ("dimensionsMm.height", f"Exceeds maximum height of {MAX_SIZE_MM['height']} mm.")
        )
    return errors


def compute_price_break_nudge(
    material: Material,
    length_mm: float,
    width_mm: float,
    height_mm: float,
    quantity: int,
) -> PriceBreakNudge | None:
    """
    If the customer is close to the next quantity discount tier, return a nudge
    showing what they would pay per part at that tier.

    'Close' is defined as within 50% of the next tier threshold
    (e.g. qty 5-9 for tier 10, qty 50-99 for tier 100).
    """
    sorted_tiers = sorted(QUANTITY_DISCOUNT_TIERS, key=lambda t: t[0])
    next_tier: tuple[int, Decimal] | None = None
    for min_qty, discount in sorted_tiers:
        if min_qty > quantity:
            next_tier = (min_qty, discount)
            break

    if next_tier is None:
        return None

    target_qty, next_discount = next_tier
    if quantity * 2 < target_qty:
        return None

    volume_cm3 = (
        Decimal(str(length_mm))
        * Decimal(str(width_mm))
        * Decimal(str(height_mm))
        / Decimal("1000")
    )
    raw_per_part = volume_cm3 * material.cost_per_cm3 + MACHINING_COST_PER_PART
    discounted_per_part = raw_per_part * (Decimal("1") - next_discount)
    target_total_standard = discounted_per_part * Decimal(str(target_qty)) + SETUP_FEE
    standard_unit_price = target_total_standard / Decimal(str(target_qty))

    return PriceBreakNudge.model_validate(
        {
            "targetQuantity": target_qty,
            "additionalUnits": target_qty - quantity,
            "nextDiscountPct": int(next_discount * 100),
            "discountedPerPartCost": _round(discounted_per_part),
            "standardUnitPrice": _round(standard_unit_price),
        }
    )


def price_part(
    material: Material,
    length_mm: float,
    width_mm: float,
    height_mm: float,
    quantity: int,
    reference_date: date | None = None,
) -> list[LeadTimeResult]:
    """
    Calculate price for all lead-time options.

    Pricing algorithm (all arithmetic in Decimal):
      1. volume_cm3 = L * W * H / 1000
      2. per_part_material = volume_cm3 * costPerCm3
      3. raw_per_part = per_part_material + MACHINING_COST_PER_PART
      4. discount = get_quantity_discount(quantity)
      5. raw_parts_cost = raw_per_part * quantity
      6. discount_amount = raw_parts_cost * discount
      7. discounted_per_part = raw_per_part * (1 - discount)
      8. parts_cost = discounted_per_part * quantity
      9. subtotal = parts_cost + SETUP_FEE
     10. For each lead time:
           total = subtotal * multiplier
           unit_price = total / quantity
     11. Round monetary fields to 2 dp (ROUND_HALF_UP) at output only.
    """
    today = reference_date or date.today()

    # Step 1: volume
    volume_cm3 = (
        Decimal(str(length_mm))
        * Decimal(str(width_mm))
        * Decimal(str(height_mm))
        / Decimal("1000")
    )

    # Step 2–3: per-part costs
    per_part_material = volume_cm3 * material.cost_per_cm3
    raw_per_part = per_part_material + MACHINING_COST_PER_PART

    # Step 4–8: quantity discount and parts total
    qty_dec = Decimal(str(quantity))
    discount_fraction = get_quantity_discount(quantity)
    raw_parts_cost = raw_per_part * qty_dec
    discount_amount = raw_parts_cost * discount_fraction
    discounted_per_part = raw_per_part * (Decimal("1") - discount_fraction)
    parts_cost = discounted_per_part * qty_dec

    # Step 9: order subtotal
    subtotal = parts_cost + SETUP_FEE
    discount_pct = int(discount_fraction * 100)

    results: list[LeadTimeResult] = []
    for lt in LEAD_TIMES:
        total = subtotal * lt.multiplier
        unit_price = total / qty_dec
        delivery_date = today + timedelta(days=lt.delivery_days)

        breakdown = Breakdown.model_validate(
            {
                "volumeCm3":              _round(volume_cm3),
                "perPartMaterialCost":    _round(per_part_material),
                "machiningCostPerPart":   _round(MACHINING_COST_PER_PART),
                "rawPerPartCost":         _round(raw_per_part),
                "rawPartsCost":           _round(raw_parts_cost),
                "quantityDiscountPct":    discount_pct,
                "discountAmount":         _round(discount_amount),
                "discountedPerPartCost":  _round(discounted_per_part),
                "partsCost":              _round(parts_cost),
                "setupFee":               _round(SETUP_FEE),
                "subtotal":               _round(subtotal),
                "leadTimeMultiplier":     float(lt.multiplier),
                "total":                  _round(total),
                "unitPrice":              _round(unit_price),
            }
        )

        results.append(
            LeadTimeResult.model_validate(
                {
                    "leadTime":     lt.option,
                    "label":        lt.label,
                    "deliveryDays": lt.delivery_days,
                    "deliveryDate": delivery_date,
                    "multiplier":   float(lt.multiplier),
                    "breakdown":    breakdown,
                }
            )
        )

    return results
