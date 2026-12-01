"""
Pricing catalogue — single source of truth.
Reviewers: change values here and re-run tests to validate a new catalogue.
"""
from decimal import Decimal
from dataclasses import dataclass


@dataclass(frozen=True)
class Material:
    code: str
    label: str
    cost_per_cm3: Decimal  # USD per cm³


@dataclass(frozen=True)
class LeadTime:
    option: str
    label: str
    multiplier: Decimal
    delivery_days: int


# ---------------------------------------------------------------------------
# Materials
# ---------------------------------------------------------------------------
MATERIALS: dict[str, Material] = {
    "aluminium-6061": Material("aluminium-6061", "Aluminium 6061", Decimal("0.12")),
    "stainless-304":  Material("stainless-304",  "Stainless Steel 304", Decimal("0.30")),
    "brass-c360":     Material("brass-c360",      "Brass C360", Decimal("0.25")),
    "pom":            Material("pom",             "POM (Delrin)", Decimal("0.06")),
}

# ---------------------------------------------------------------------------
# CNC machining constants
# ---------------------------------------------------------------------------
SETUP_FEE = Decimal("50.00")           # per order
MACHINING_COST_PER_PART = Decimal("8.00")  # per part
MAX_SIZE_MM = {"length": 400, "width": 400, "height": 150}  # mm

# ---------------------------------------------------------------------------
# Quantity discount tiers: (min_qty, discount_fraction)
# ---------------------------------------------------------------------------
QUANTITY_DISCOUNT_TIERS: list[tuple[int, Decimal]] = [
    (100, Decimal("0.20")),
    (10,  Decimal("0.10")),
    (1,   Decimal("0.00")),
]

# ---------------------------------------------------------------------------
# Lead times
# ---------------------------------------------------------------------------
LEAD_TIMES: list[LeadTime] = [
    LeadTime("economy",   "Economy",   Decimal("0.9"), 10),
    LeadTime("standard",  "Standard",  Decimal("1.0"),  5),
    LeadTime("expedited", "Expedited", Decimal("1.5"),  2),
]
LEAD_TIMES_BY_OPTION: dict[str, LeadTime] = {lt.option: lt for lt in LEAD_TIMES}
