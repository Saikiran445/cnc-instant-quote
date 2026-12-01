"""
Unit tests for the pure pricing engine.
Every edge case in the assignment spec is covered here.
"""
import pytest
from datetime import date

from app.catalogue import MATERIALS
from app.pricing import (
    price_part,
    get_quantity_discount,
    validate_dimensions,
    compute_price_break_nudge,
)


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------
AL = MATERIALS["aluminium-6061"]
SS = MATERIALS["stainless-304"]
REF = date(2026, 1, 1)


def quote_standard(material, l, w, h, qty):
    """Return the Standard lead-time result only."""
    results = price_part(material, l, w, h, qty, reference_date=REF)
    return next(r for r in results if r.lead_time == "standard")


# ---------------------------------------------------------------------------
# Worked example from the spec
# ---------------------------------------------------------------------------
class TestWorkedExample:
    """Aluminium 6061, 50×40×20 mm, qty=25, Standard -> total $338.00"""

    def test_total_standard(self):
        r = quote_standard(AL, 50, 40, 20, 25)
        assert r.breakdown.total == 338.00

    def test_unit_price_standard(self):
        r = quote_standard(AL, 50, 40, 20, 25)
        assert r.breakdown.unit_price == 13.52

    def test_volume(self):
        r = quote_standard(AL, 50, 40, 20, 25)
        assert r.breakdown.volume_cm3 == 40.0

    def test_per_part_material_cost(self):
        r = quote_standard(AL, 50, 40, 20, 25)
        assert r.breakdown.per_part_material_cost == 4.80

    def test_raw_per_part_cost(self):
        r = quote_standard(AL, 50, 40, 20, 25)
        assert r.breakdown.raw_per_part_cost == 12.80

    def test_raw_parts_cost(self):
        r = quote_standard(AL, 50, 40, 20, 25)
        assert r.breakdown.raw_parts_cost == 320.00

    def test_quantity_discount_pct(self):
        r = quote_standard(AL, 50, 40, 20, 25)
        assert r.breakdown.quantity_discount_pct == 10

    def test_discount_amount(self):
        r = quote_standard(AL, 50, 40, 20, 25)
        assert r.breakdown.discount_amount == 32.00

    def test_discounted_per_part(self):
        r = quote_standard(AL, 50, 40, 20, 25)
        assert r.breakdown.discounted_per_part_cost == 11.52

    def test_parts_cost(self):
        r = quote_standard(AL, 50, 40, 20, 25)
        assert r.breakdown.parts_cost == 288.00

    def test_setup_fee(self):
        r = quote_standard(AL, 50, 40, 20, 25)
        assert r.breakdown.setup_fee == 50.00

    def test_subtotal(self):
        r = quote_standard(AL, 50, 40, 20, 25)
        assert r.breakdown.subtotal == 338.00


# ---------------------------------------------------------------------------
# All three lead-time options (Aluminium, 50×40×20, qty=25)
# ---------------------------------------------------------------------------
class TestAllLeadTimes:
    def test_economy_total(self):
        results = price_part(AL, 50, 40, 20, 25, reference_date=REF)
        eco = next(r for r in results if r.lead_time == "economy")
        # 338 × 0.9 = 304.20
        assert eco.breakdown.total == 304.20

    def test_economy_unit_price(self):
        results = price_part(AL, 50, 40, 20, 25, reference_date=REF)
        eco = next(r for r in results if r.lead_time == "economy")
        # 304.20 / 25 = 12.168 -> 12.17
        assert eco.breakdown.unit_price == 12.17

    def test_expedited_total(self):
        results = price_part(AL, 50, 40, 20, 25, reference_date=REF)
        exp = next(r for r in results if r.lead_time == "expedited")
        # 338 × 1.5 = 507.00
        assert exp.breakdown.total == 507.00

    def test_expedited_unit_price(self):
        results = price_part(AL, 50, 40, 20, 25, reference_date=REF)
        exp = next(r for r in results if r.lead_time == "expedited")
        # 507 / 25 = 20.28
        assert exp.breakdown.unit_price == 20.28

    def test_returns_three_results(self):
        results = price_part(AL, 50, 40, 20, 25, reference_date=REF)
        assert len(results) == 3

    def test_delivery_dates(self):
        results = price_part(AL, 50, 40, 20, 25, reference_date=REF)
        by_option = {r.lead_time: r for r in results}
        assert by_option["economy"].delivery_days == 10
        assert by_option["economy"].delivery_date == date(2026, 1, 11)
        assert by_option["standard"].delivery_days == 5
        assert by_option["standard"].delivery_date == date(2026, 1, 6)
        assert by_option["expedited"].delivery_days == 2
        assert by_option["expedited"].delivery_date == date(2026, 1, 3)


# ---------------------------------------------------------------------------
# Quantity discount boundaries
# ---------------------------------------------------------------------------
class TestQuantityDiscounts:
    @pytest.mark.parametrize("qty, expected_pct", [
        (1,   0),
        (9,   0),
        (10,  10),
        (99,  10),
        (100, 20),
        (500, 20),
    ])
    def test_discount_tier(self, qty, expected_pct):
        r = quote_standard(AL, 50, 40, 20, qty)
        assert r.breakdown.quantity_discount_pct == expected_pct

    def test_no_discount_qty_1(self):
        r = quote_standard(AL, 10, 10, 10, 1)
        # volume=1 cm³, mat=0.12, raw/part=8.12, 0% disc, parts=8.12, subtotal=58.12
        assert r.breakdown.quantity_discount_pct == 0
        assert r.breakdown.discount_amount == 0.00
        assert r.breakdown.total == 58.12

    def test_twenty_pct_discount_qty_100(self):
        r = quote_standard(AL, 10, 10, 10, 100)
        # raw/part=8.12 -> disc=6.496, parts=649.60, subtotal=699.60, std ×1.0 = 699.60
        assert r.breakdown.quantity_discount_pct == 20
        assert r.breakdown.total == 699.60

    def test_below_minimum_quantity_returns_zero_discount(self):
        assert get_quantity_discount(0) == 0


# ---------------------------------------------------------------------------
# Price-break nudge
# ---------------------------------------------------------------------------
class TestPriceBreakNudge:
    def test_nudge_shown_when_close_to_10(self):
        nudge = compute_price_break_nudge(AL, 50, 40, 20, 8)
        assert nudge is not None
        assert nudge.target_quantity == 10
        assert nudge.additional_units == 2
        assert nudge.next_discount_pct == 10
        assert nudge.discounted_per_part_cost == 11.52
        assert nudge.standard_unit_price == 16.52

    def test_no_nudge_when_far_from_tier(self):
        assert compute_price_break_nudge(AL, 50, 40, 20, 2) is None
        assert compute_price_break_nudge(AL, 50, 40, 20, 25) is None

    def test_nudge_shown_when_close_to_100(self):
        nudge = compute_price_break_nudge(AL, 50, 40, 20, 90)
        assert nudge is not None
        assert nudge.target_quantity == 100
        assert nudge.additional_units == 10
        assert nudge.next_discount_pct == 20

    def test_no_nudge_at_top_tier(self):
        assert compute_price_break_nudge(AL, 50, 40, 20, 100) is None


# ---------------------------------------------------------------------------
# Dimension / size validation
# ---------------------------------------------------------------------------
class TestDimensionValidation:
    def test_no_errors_for_valid_dims(self):
        assert validate_dimensions(100, 100, 100) == []

    def test_max_boundary_valid(self):
        assert validate_dimensions(400, 400, 150) == []

    def test_length_exceeded(self):
        errors = validate_dimensions(401, 100, 100)
        fields = [e[0] for e in errors]
        assert "dimensionsMm.length" in fields

    def test_width_exceeded(self):
        errors = validate_dimensions(100, 401, 100)
        fields = [e[0] for e in errors]
        assert "dimensionsMm.width" in fields

    def test_height_exceeded(self):
        errors = validate_dimensions(100, 100, 151)
        fields = [e[0] for e in errors]
        assert "dimensionsMm.height" in fields

    def test_multiple_violations(self):
        errors = validate_dimensions(401, 401, 151)
        assert len(errors) == 3


# ---------------------------------------------------------------------------
# Different materials
# ---------------------------------------------------------------------------
class TestMaterials:
    def test_stainless_steel_higher_cost(self):
        al_total = quote_standard(AL, 50, 40, 20, 10).breakdown.total
        ss_total = quote_standard(SS, 50, 40, 20, 10).breakdown.total
        assert ss_total > al_total

    def test_all_catalogue_materials_work(self):
        for code, mat in MATERIALS.items():
            results = price_part(mat, 10, 10, 10, 1, reference_date=REF)
            assert len(results) == 3, f"Failed for material {code}"
