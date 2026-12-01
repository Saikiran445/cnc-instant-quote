import { test, expect } from '@playwright/test';

test.describe('CNC Instant-Quote End-to-End', () => {
  test('loads catalogue from FastAPI and reproduces the worked example', async ({ page }) => {
    await page.goto('/');

    // Materials loaded from /api/catalogue
    const materialOptions = page.locator('#material option:not([disabled])');
    await expect(materialOptions).toHaveCount(4);

    // Worked example defaults: Aluminium 6061, 50x40x20, qty=25 -> Standard $338.00 ($13.52/part)
    const ecoCard = page.getByTestId('lead-card-economy');
    const stdCard = page.getByTestId('lead-card-standard');
    const expCard = page.getByTestId('lead-card-expedited');

    await expect(ecoCard).toContainText('$304.20');
    await expect(stdCard).toContainText('$338.00');
    await expect(stdCard).toContainText('$13.52 / part');
    await expect(expCard).toContainText('$507.00');

    await expect(page.getByTestId('breakdown-panel')).toContainText('Price Breakdown — Standard');
    await expect(page.getByTestId('breakdown-total')).toHaveText('$338.00');
  });

  test('debounces rapid typing and updates live pricing + breakdown on lead-time click', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('breakdown-total')).toHaveText('$338.00');

    let quoteRequestCount = 0;
    page.on('request', (req) => {
      if (req.url().includes('/api/quote') && req.method() === 'POST') {
        quoteRequestCount++;
      }
    });

    // Rapidly type quantity "100" keystroke by keystroke
    const qtyInput = page.locator('#quantity');
    await qtyInput.click();
    await qtyInput.fill('');
    await qtyInput.type('100', { delay: 40 });

    // Wait for debounced quote to settle (100 parts, 20% off: 12.80*0.8 = 10.24*100 + 50 = $1,074.00)
    await expect(page.getByTestId('breakdown-total')).toHaveText('$1,074.00');
    expect(quoteRequestCount).toBe(1);

    // Select Expedited card -> 1074 * 1.5 = $1,611.00
    await page.getByTestId('lead-card-expedited').click();
    await expect(page.getByTestId('breakdown-panel')).toContainText('Price Breakdown — Expedited');
    await expect(page.getByTestId('breakdown-total')).toHaveText('$1,611.00');
  });

  test('persists configuration and selected lead time across page refresh', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('breakdown-total')).toHaveText('$338.00');

    await page.locator('#material').selectOption('stainless-304');
    await page.locator('#dim-length').fill('100');
    await page.locator('#quantity').fill('10');
    await page.getByTestId('lead-card-economy').click();

    await expect(page).toHaveURL(/material=stainless-304/);
    await expect(page).toHaveURL(/l=100/);
    await expect(page).toHaveURL(/qty=10/);
    await expect(page).toHaveURL(/lt=economy/);

    const totalBeforeReload = await page.getByTestId('breakdown-total').textContent();

    await page.reload();

    await expect(page.locator('#material')).toHaveValue('stainless-304');
    await expect(page.locator('#dim-length')).toHaveValue('100');
    await expect(page.locator('#quantity')).toHaveValue('10');
    await expect(page.getByTestId('breakdown-panel')).toContainText('Price Breakdown — Economy');
    await expect(page.getByTestId('breakdown-total')).toHaveText(totalBeforeReload!.trim());
  });

  test('always displays price matching current form values even when API responses arrive out of order', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('breakdown-total')).toHaveText('$338.00');

    // Intercept /api/quote: delay qty=15 by 900ms, let qty=30 return immediately
    await page.route('**/api/quote', async (route) => {
      const body = route.request().postDataJSON() as { quantity: number };
      try {
        const response = await route.fetch();
        if (body.quantity === 15) {
          await new Promise((r) => setTimeout(r, 900));
        }
        await route.fulfill({ response });
      } catch {
        // Expected when switchMap aborts the stale request or test tears down
      }
    });

    // Trigger slow request for qty=15
    await page.locator('#quantity').fill('15');
    await page.waitForTimeout(450); // ensure debounce fired req #1

    // Immediately change to qty=30 (12.80*0.9*30 + 50 = $395.60)
    await page.locator('#quantity').fill('30');
    await expect(page.getByTestId('breakdown-total')).toHaveText('$395.60');

    // Wait until delayed response window passes; UI must STILL show $395.60 for qty=30
    await page.waitForTimeout(1000);
    await expect(page.getByTestId('breakdown-total')).toHaveText('$395.60');
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  });

  test('maps FastAPI 422 field errors directly onto the offending input field', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('breakdown-total')).toHaveText('$338.00');

    await page.locator('#dim-length').fill('500');

    const lengthError = page.getByTestId('error-length');
    await expect(lengthError).toBeVisible();
    await expect(lengthError).toContainText('Exceeds maximum length of 400 mm.');
    await expect(page.getByTestId('quote-empty')).toBeVisible();
  });

  test('shows price-break nudge and applies target quantity on click', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('breakdown-total')).toHaveText('$338.00');

    await page.locator('#quantity').fill('8');
    const nudge = page.getByTestId('price-nudge');
    await expect(nudge).toBeVisible();
    await expect(nudge).toContainText('Order 10');
    await expect(nudge).toContainText('$11.52');
    await expect(nudge).toContainText('10%');

    await page.getByTestId('apply-nudge-btn').click();
    await expect(page.locator('#quantity')).toHaveValue('10');
    // 10 parts * $11.52 + $50 = $165.20
    await expect(page.getByTestId('breakdown-total')).toHaveText('$165.20');
  });

  test('renders cleanly on mobile viewport without horizontal overflow', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/');
    await expect(page.getByTestId('breakdown-total')).toHaveText('$338.00');

    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(hasOverflow).toBe(false);
  });

  test('handles unknown material from URL and multiple simultaneous API 422 errors', async ({ page }) => {
    await page.goto('/?material=titanium&l=50&w=40&h=20&qty=25');
    await expect(page.getByTestId('error-material')).toContainText("Unknown material 'titanium'");
    await expect(page.getByTestId('quote-empty')).toBeVisible();

    await page.locator('#material').selectOption('aluminium-6061');
    await page.locator('#dim-length').fill('500');
    await page.locator('#dim-width').fill('500');
    await page.locator('#dim-height').fill('200');

    await expect(page.getByTestId('error-length')).toContainText('Exceeds maximum length of 400 mm.');
    await expect(page.getByTestId('error-width')).toContainText('Exceeds maximum width of 400 mm.');
    await expect(page.getByTestId('error-height')).toContainText('Exceeds maximum height of 150 mm.');
  });

  test('validates zero, negative, empty, and fractional inputs cleanly in the browser', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('breakdown-total')).toHaveText('$338.00');

    await page.locator('#dim-length').fill('0');
    await expect(page.getByTestId('error-length')).toContainText('Must be greater than 0.');
    await expect(page.getByTestId('quote-empty')).toBeVisible();

    await page.locator('#dim-length').fill('-5');
    await expect(page.getByTestId('error-length')).toContainText('Must be greater than 0.');

    await page.locator('#dim-length').fill('');
    await expect(page.getByTestId('error-length')).toContainText('This field is required.');

    await page.locator('#dim-length').fill('50');
    await page.locator('#quantity').fill('2.5');
    await expect(page.getByTestId('error-quantity')).toContainText('Must be a whole number.');

    await page.locator('#quantity').fill('25');
    await expect(page.getByTestId('breakdown-total')).toHaveText('$338.00');
  });
});
