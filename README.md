# CNC Instant-Quote — Full-Stack Take-Home Assignment

An instant-quote web application for CNC-machined parts built with **FastAPI** (Python) and **Angular 17** (standalone components + signals).

---

## Quick Start

### Prerequisites
- **Python 3.10+** (for FastAPI & Pydantic v2)
- **Node.js 18+** and **npm** (for Angular CLI)

### 1. Backend (FastAPI)

```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt

# Run the API server on http://localhost:8000
uvicorn app.main:app --reload --port 8000
```

Run backend unit & integration tests (with coverage):

```bash
cd backend
pytest --cov=app --cov-report=term-missing
```

> Health probe available at `GET /health`; interactive Swagger docs at `http://localhost:8000/docs`. CORS origins default to `http://localhost:4200,http://127.0.0.1:4200` and can be overridden via `ALLOWED_ORIGINS`.

### 2. Frontend (Angular 17)

```bash
cd frontend
npm install

# Run the dev server on http://localhost:4200 (proxies /api -> http://127.0.0.1:8000)
npm start
```

Build and run frontend unit tests (with coverage):

```bash
cd frontend
npm run build
npm run test:ci -- --code-coverage   # headless single-run (or `npm test` for watch mode)
```

### 3. End-to-End Tests (Playwright — Live Backend + Frontend)

```bash
cd e2e
npm install
npx playwright install chromium   # skip if Chrome is already installed locally
npm test
```

`playwright.config.ts` automatically starts both FastAPI (`:8000`) and Angular (`:4200`), runs the browser E2E suite (live quoting, debouncing, out-of-order response protection, API `422` field errors, URL persistence, price-break nudge, and mobile layout), and shuts both servers down cleanly.

> Open `http://localhost:4200` in your browser while the FastAPI server is running on port `8000`.

---

## Project Structure

```
cnc-quote/
├── backend/
│   ├── app/
│   │   ├── catalogue.py        # Fixed pricing catalogue (single source of truth)
│   │   ├── pricing.py          # Pure Decimal pricing engine & nudge logic
│   │   ├── schemas.py          # Pydantic v2 request/response models
│   │   ├── exceptions.py       # Consistent 422 ErrorResponse handler
│   │   ├── routers/quote.py    # GET /api/catalogue & POST /api/quote
│   │   └── main.py             # FastAPI app, CORS, request timing middleware
│   ├── tests/
│   │   ├── test_pricing.py     # Unit tests (worked example, boundaries, validation)
│   │   └── test_api.py         # Integration tests via TestClient
│   ├── requirements.txt
│   └── pyproject.toml
│
├── frontend/
│   └── src/app/
│       ├── core/
│       │   ├── models/         # TypeScript interfaces matching API contract
│       │   └── services/       # CatalogueService (cached) & QuoteService + HTTP specs
│       └── features/quote/
│           ├── quote-page/     # Live RxJS orchestration, URL state, error mapping
│           ├── quote-form/     # Reactive form + field-level error rendering
│           ├── lead-time-cards/# Side-by-side Economy / Standard / Expedited cards
│           ├── breakdown-panel/# Line-by-line cost breakdown for selected option
│           └── price-nudge/    # Bonus: next discount-tier tip with 1-click apply
│
└── e2e/
    ├── playwright.config.ts    # Auto-starts FastAPI + Angular for E2E runs
    └── tests/quote-e2e.spec.ts # Full-stack browser E2E tests (Chromium/Chrome)
```

---

## Approach & Key Decisions

### 1. Money & Rounding
- All intermediate calculations in `backend/app/pricing.py` use Python's `decimal.Decimal` (converting float dimension inputs via `Decimal(str(x))`) so binary floating-point representation issues (e.g., `0.1 + 0.2`) never occur.
- Rounding is applied **only at the output boundary** using `ROUND_HALF_UP` to 2 decimal places (`0.01`).
- Example verification (Aluminium 6061, `50 × 40 × 20 mm`, qty `25`, Standard):
  - Volume: `40.00 cm³`
  - Per-part cost: `40 × $0.12 + $8.00 = $12.80`
  - Parts cost: `25 × $12.80 = $320.00`
  - Quantity discount (`10%`): `-$32.00` (`$288.00` discounted parts cost, `$11.52/part`)
  - Setup fee: `$50.00` → Subtotal: `$338.00`
  - Standard (`×1.0`): **`$338.00`** (`$13.52` per part)

### 2. Separation of Concerns (Frontend vs. Backend)
- **Single source of truth:** All pricing formulas, material costs, discount tiers, and machine envelope limits (`400 × 400 × 150 mm`) live strictly in the Python backend (`catalogue.py` / `pricing.py`). The frontend never calculates prices or hardcodes material rates.
- **Validation split:**
  - The Angular form handles structural input checks (`required`, `> 0`, whole-number quantity) to avoid noisy requests while a user clears or types an input.
  - Domain rules (material catalogue membership, max machine envelope dimensions) are validated by the API and returned as consistent `422` `{ errors: [{ field, message }] }` payloads, which `QuotePageComponent` maps directly beneath the offending input field.

### 3. Live Repricing & Out-of-Order Response Handling
- `QuotePageComponent` connects `form.valueChanges` to `debounceTime(350)` + `switchMap`.
- `switchMap` automatically unsubscribes from (and cancels via Angular `HttpClient` abort) any in-flight `POST /api/quote` request when newer form values arrive.
- In addition, each edit increments a monotonic sequence number (`latestEditSeq`) checked before applying any response, guaranteeing that stale or out-of-order responses never overwrite the price for the current form state.
- When the form becomes invalid or an error occurs, stale quote results are cleared so the UI never displays a mismatched price.

### 4. Bonus Features Implemented
- **Price-break nudge:** When quantity is within 50% of the next discount tier (`5–9` for 10% off at 10; `50–99` for 20% off at 100), the API computes `priceBreakNudge` and the UI offers a one-click **Apply** button.
- **Survives refresh / shareable link:** Valid form configuration and selected lead time are synced to URL query parameters (`?material=...&l=...&w=...&h=...&qty=...&lt=...`) and restored on load.
- **Responsive layout:** Adapts cleanly to mobile viewports (`<= 900px` single-column layout, stacked dimension fields and lead-time cards below `720px` / `600px`).

---

## Assumptions & Trade-offs

| Topic | Decision | Trade-off / Alternative |
|---|---|---|
| **Delivery dates** | Computed as `today + deliveryDays` (calendar days) | Production systems would skip weekends/shop holidays using business-day calendars. |
| **Setup fee & lead-time multiplier** | Applied to `(discounted parts + setup fee)` to match the worked example (`338.00 × multiplier`). | An alternative model would apply the rush multiplier only to machining/parts, not setup. |
| **Nudge threshold ("close")** | Defined as `quantity * 2 >= next_tier` (`5–9` → 10, `50–99` → 100). | Could alternatively be configurable per tier or dollar-savings based. |
| **Max dimensions validation** | Enforced on the backend (`catalogue.py`) rather than hardcoded in Angular `Validators.max()`. | Trades one debounced round-trip on oversized values for true single-source-of-truth limits (easy to change in `catalogue.py`). |
| **Client-side initial defaults** | Pre-populates the worked example (`aluminium-6061`, `50×40×20`, `25`) when no URL params exist. | Immediately demonstrates live pricing on load rather than showing an empty screen. |

---

## What I Would Do With More Time
- Add **multi-part order cart** support (configuring multiple line items sharing a single order or per-part setup logic).
- Support **STEP / STL CAD file upload** to auto-extract bounding-box dimensions and true part volume vs. bounding-box waste.
- Containerize with `Dockerfile`s and `docker-compose.yml` (including an nginx reverse proxy for `/api` in production mode).
- Add a lightweight **catalogue reload / admin endpoint** or JSON config file loader if pricing rules move out of code.
