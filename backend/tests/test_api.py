"""
Integration tests for the FastAPI endpoints.
Uses Starlette TestClient.
"""
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


# ---------------------------------------------------------------------------
# GET /api/catalogue
# ---------------------------------------------------------------------------
class TestCatalogueEndpoint:
    def test_returns_200(self):
        resp = client.get("/api/catalogue")
        assert resp.status_code == 200

    def test_has_materials(self):
        data = client.get("/api/catalogue").json()
        assert len(data["materials"]) == 4

    def test_material_shape(self):
        data = client.get("/api/catalogue").json()
        mat = data["materials"][0]
        assert "code" in mat
        assert "label" in mat
        assert "costPerCm3" in mat

    def test_has_lead_times(self):
        data = client.get("/api/catalogue").json()
        assert len(data["leadTimes"]) == 3

    def test_lead_time_shape(self):
        data = client.get("/api/catalogue").json()
        lt = data["leadTimes"][0]
        assert "option" in lt
        assert "label" in lt
        assert "multiplier" in lt
        assert "deliveryDays" in lt

    def test_has_max_size_and_discount_tiers(self):
        data = client.get("/api/catalogue").json()
        assert data["maxSizeMm"] == {"length": 400, "width": 400, "height": 150}
        assert len(data["discountTiers"]) == 3


# ---------------------------------------------------------------------------
# POST /api/quote — happy path
# ---------------------------------------------------------------------------
VALID_PAYLOAD = {
    "material": "aluminium-6061",
    "quantity": 25,
    "dimensionsMm": {"length": 50, "width": 40, "height": 20},
}


class TestQuoteHappyPath:
    def test_returns_200(self):
        resp = client.post("/api/quote", json=VALID_PAYLOAD)
        assert resp.status_code == 200

    def test_returns_three_results(self):
        data = client.post("/api/quote", json=VALID_PAYLOAD).json()
        assert len(data["results"]) == 3

    def test_worked_example_total(self):
        data = client.post("/api/quote", json=VALID_PAYLOAD).json()
        standard = next(r for r in data["results"] if r["leadTime"] == "standard")
        assert standard["breakdown"]["total"] == 338.00

    def test_worked_example_unit_price(self):
        data = client.post("/api/quote", json=VALID_PAYLOAD).json()
        standard = next(r for r in data["results"] if r["leadTime"] == "standard")
        assert standard["breakdown"]["unitPrice"] == 13.52

    def test_result_has_delivery_date(self):
        data = client.post("/api/quote", json=VALID_PAYLOAD).json()
        for r in data["results"]:
            assert "deliveryDate" in r

    def test_breakdown_keys_present(self):
        data = client.post("/api/quote", json=VALID_PAYLOAD).json()
        bd = data["results"][0]["breakdown"]
        for key in [
            "volumeCm3", "perPartMaterialCost", "machiningCostPerPart",
            "rawPerPartCost", "rawPartsCost", "quantityDiscountPct",
            "discountAmount", "discountedPerPartCost",
            "partsCost", "setupFee", "subtotal", "leadTimeMultiplier",
            "total", "unitPrice",
        ]:
            assert key in bd, f"Missing key: {key}"

    def test_nudge_present_when_close_to_break(self):
        data = client.post("/api/quote", json={**VALID_PAYLOAD, "quantity": 8}).json()
        assert data["priceBreakNudge"] is not None
        assert data["priceBreakNudge"]["targetQuantity"] == 10

    def test_nudge_null_when_far_from_break(self):
        data = client.post("/api/quote", json=VALID_PAYLOAD).json()
        assert data["priceBreakNudge"] is None


# ---------------------------------------------------------------------------
# POST /api/quote — validation errors (consistent ErrorResponse shape)
# ---------------------------------------------------------------------------
class TestQuoteValidationErrors:
    def test_unknown_material_returns_422(self):
        resp = client.post("/api/quote", json={**VALID_PAYLOAD, "material": "unobtainium"})
        assert resp.status_code == 422

    def test_unknown_material_error_field(self):
        data = client.post("/api/quote", json={**VALID_PAYLOAD, "material": "unobtainium"}).json()
        fields = [e["field"] for e in data["errors"]]
        assert "material" in fields

    def test_zero_quantity_returns_422_with_field_error(self):
        resp = client.post("/api/quote", json={**VALID_PAYLOAD, "quantity": 0})
        assert resp.status_code == 422
        fields = [e["field"] for e in resp.json()["errors"]]
        assert "quantity" in fields

    def test_fractional_quantity_returns_422_with_field_error(self):
        resp = client.post("/api/quote", json={**VALID_PAYLOAD, "quantity": 2.5})
        assert resp.status_code == 422
        fields = [e["field"] for e in resp.json()["errors"]]
        assert "quantity" in fields

    def test_negative_dimension_returns_422_with_field_error(self):
        payload = {**VALID_PAYLOAD, "dimensionsMm": {"length": -1, "width": 40, "height": 20}}
        resp = client.post("/api/quote", json=payload)
        assert resp.status_code == 422
        fields = [e["field"] for e in resp.json()["errors"]]
        assert "dimensionsMm.length" in fields

    def test_oversized_length_returns_422(self):
        payload = {**VALID_PAYLOAD, "dimensionsMm": {"length": 500, "width": 40, "height": 20}}
        resp = client.post("/api/quote", json=payload)
        assert resp.status_code == 422
        fields = [e["field"] for e in resp.json()["errors"]]
        assert "dimensionsMm.length" in fields

    def test_oversized_height_error_field(self):
        payload = {**VALID_PAYLOAD, "dimensionsMm": {"length": 50, "width": 40, "height": 200}}
        data = client.post("/api/quote", json=payload).json()
        fields = [e["field"] for e in data["errors"]]
        assert "dimensionsMm.height" in fields

    def test_missing_dimensions_returns_422_with_field_error(self):
        payload = {"material": "aluminium-6061", "quantity": 10}
        resp = client.post("/api/quote", json=payload)
        assert resp.status_code == 422
        fields = [e["field"] for e in resp.json()["errors"]]
        assert "dimensionsMm" in fields

    def test_multiple_errors_returned_together(self):
        payload = {**VALID_PAYLOAD, "dimensionsMm": {"length": 500, "width": 500, "height": 200}}
        data = client.post("/api/quote", json=payload).json()
        assert len(data["errors"]) == 3

    def test_bool_quantity_returns_422_with_field_error(self):
        resp = client.post("/api/quote", json={**VALID_PAYLOAD, "quantity": True})
        assert resp.status_code == 422
        fields = [e["field"] for e in resp.json()["errors"]]
        assert "quantity" in fields


class TestHealthAndHeaders:
    def test_health_endpoint(self):
        resp = client.get("/health")
        assert resp.status_code == 200
        assert resp.json() == {"status": "ok"}
        assert "x-process-time-ms" in resp.headers
