import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { provideRouter, ActivatedRoute } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { Subject, of } from 'rxjs';

import { QuotePageComponent } from './quote-page.component';
import { CatalogueService } from '../../../core/services/catalogue.service';
import { QuoteService } from '../../../core/services/quote.service';
import { CatalogueResponse } from '../../../core/models/catalogue.model';
import { QuoteRequest, QuoteResponse } from '../../../core/models/quote.model';

const MOCK_CATALOGUE: CatalogueResponse = {
  materials: [
    { code: 'aluminium-6061', label: 'Aluminium 6061', costPerCm3: 0.12 },
    { code: 'stainless-304', label: 'Stainless Steel 304', costPerCm3: 0.30 },
  ],
  leadTimes: [
    { option: 'economy', label: 'Economy', multiplier: 0.9, deliveryDays: 10 },
    { option: 'standard', label: 'Standard', multiplier: 1.0, deliveryDays: 5 },
    { option: 'expedited', label: 'Expedited', multiplier: 1.5, deliveryDays: 2 },
  ],
  maxSizeMm: { length: 400, width: 400, height: 150 },
  discountTiers: [
    { minQuantity: 1, discountPct: 0 },
    { minQuantity: 10, discountPct: 10 },
    { minQuantity: 100, discountPct: 20 },
  ],
};

function makeQuoteResponse(standardTotal: number, withNudge = false): QuoteResponse {
  return {
    results: [
      {
        leadTime: 'economy',
        label: 'Economy',
        deliveryDays: 10,
        deliveryDate: '2026-12-10',
        multiplier: 0.9,
        breakdown: {
          volumeCm3: 40,
          perPartMaterialCost: 4.8,
          machiningCostPerPart: 8,
          rawPerPartCost: 12.8,
          rawPartsCost: 320,
          quantityDiscountPct: 10,
          discountAmount: 32,
          discountedPerPartCost: 11.52,
          partsCost: 288,
          setupFee: 50,
          subtotal: standardTotal,
          leadTimeMultiplier: 0.9,
          total: Number((standardTotal * 0.9).toFixed(2)),
          unitPrice: 12.17,
        },
      },
      {
        leadTime: 'standard',
        label: 'Standard',
        deliveryDays: 5,
        deliveryDate: '2026-12-05',
        multiplier: 1.0,
        breakdown: {
          volumeCm3: 40,
          perPartMaterialCost: 4.8,
          machiningCostPerPart: 8,
          rawPerPartCost: 12.8,
          rawPartsCost: 320,
          quantityDiscountPct: 10,
          discountAmount: 32,
          discountedPerPartCost: 11.52,
          partsCost: 288,
          setupFee: 50,
          subtotal: standardTotal,
          leadTimeMultiplier: 1.0,
          total: standardTotal,
          unitPrice: 13.52,
        },
      },
      {
        leadTime: 'expedited',
        label: 'Expedited',
        deliveryDays: 2,
        deliveryDate: '2026-12-02',
        multiplier: 1.5,
        breakdown: {
          volumeCm3: 40,
          perPartMaterialCost: 4.8,
          machiningCostPerPart: 8,
          rawPerPartCost: 12.8,
          rawPartsCost: 320,
          quantityDiscountPct: 10,
          discountAmount: 32,
          discountedPerPartCost: 11.52,
          partsCost: 288,
          setupFee: 50,
          subtotal: standardTotal,
          leadTimeMultiplier: 1.5,
          total: Number((standardTotal * 1.5).toFixed(2)),
          unitPrice: 20.28,
        },
      },
    ],
    priceBreakNudge: withNudge
      ? {
          targetQuantity: 10,
          additionalUnits: 2,
          nextDiscountPct: 10,
          discountedPerPartCost: 11.52,
          standardUnitPrice: 16.52,
        }
      : null,
  };
}

describe('QuotePageComponent', () => {
  let fixture: ComponentFixture<QuotePageComponent>;
  let component: QuotePageComponent;
  let quoteServiceSpy: jasmine.SpyObj<QuoteService>;
  let catalogueServiceSpy: jasmine.SpyObj<CatalogueService>;

  beforeEach(async () => {
    catalogueServiceSpy = jasmine.createSpyObj('CatalogueService', ['getCatalogue']);
    catalogueServiceSpy.getCatalogue.and.returnValue(of(MOCK_CATALOGUE));

    quoteServiceSpy = jasmine.createSpyObj('QuoteService', ['getQuote']);
    quoteServiceSpy.getQuote.and.returnValue(of(makeQuoteResponse(338)));

    await TestBed.configureTestingModule({
      imports: [QuotePageComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParams: {} } },
        },
        { provide: CatalogueService, useValue: catalogueServiceSpy },
        { provide: QuoteService, useValue: quoteServiceSpy },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(QuotePageComponent);
    component = fixture.componentInstance;
  });

  it('loads catalogue and fetches initial quote for default configuration', fakeAsync(() => {
    fixture.detectChanges();
    tick(350);
    fixture.detectChanges();

    expect(catalogueServiceSpy.getCatalogue).toHaveBeenCalledTimes(1);
    expect(quoteServiceSpy.getQuote).toHaveBeenCalledTimes(1);
    expect(fixture.nativeElement.querySelector('[data-testid="lead-card-standard"]').textContent).toContain('$338.00');
  }));

  it('debounces rapid edits so it does not send a request on every keystroke', fakeAsync(() => {
    fixture.detectChanges();
    tick(350);
    quoteServiceSpy.getQuote.calls.reset();

    component.form.get('quantity')?.setValue(10);
    tick(100);
    component.form.get('quantity')?.setValue(15);
    tick(100);
    component.form.get('quantity')?.setValue(20);
    tick(349);
    expect(quoteServiceSpy.getQuote).not.toHaveBeenCalled();

    tick(1);
    expect(quoteServiceSpy.getQuote).toHaveBeenCalledTimes(1);
    const lastArg = quoteServiceSpy.getQuote.calls.mostRecent().args[0] as QuoteRequest;
    expect(lastArg.quantity).toBe(20);
  }));

  it('ignores out-of-order responses and always displays the price for current form values', fakeAsync(() => {
    const req1$ = new Subject<QuoteResponse>();
    const req2$ = new Subject<QuoteResponse>();
    let callCount = 0;

    quoteServiceSpy.getQuote.and.callFake(() => {
      callCount++;
      return callCount === 1 ? req1$.asObservable() : req2$.asObservable();
    });

    fixture.detectChanges();
    tick(350); // triggers req1$ (for qty=25)
    expect(component.isQuoting()).toBeTrue();

    // User edits quantity while req1$ is still in flight
    component.form.get('quantity')?.setValue(50);
    tick(350); // triggers req2$ (for qty=50)

    // req2$ resolves first with $626.00
    req2$.next(makeQuoteResponse(626));
    req2$.complete();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[data-testid="breakdown-total"]').textContent).toContain('$626.00');

    // Old req1$ emits late with $338.00 -> must NOT overwrite $626.00
    req1$.next(makeQuoteResponse(338));
    req1$.complete();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[data-testid="breakdown-total"]').textContent).toContain('$626.00');
  }));

  it('shows loading state while quote request is in flight', fakeAsync(() => {
    const pending$ = new Subject<QuoteResponse>();
    quoteServiceSpy.getQuote.and.returnValue(pending$.asObservable());

    fixture.detectChanges();
    tick(350);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[data-testid="quote-loading"]')).toBeTruthy();

    pending$.next(makeQuoteResponse(338));
    pending$.complete();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[data-testid="quote-loading"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="lead-card-standard"]')).toBeTruthy();
  }));

  it('updates breakdown panel when user selects a different lead time card', fakeAsync(() => {
    fixture.detectChanges();
    tick(350);
    fixture.detectChanges();

    const expeditedCard = fixture.nativeElement.querySelector('[data-testid="lead-card-expedited"]') as HTMLButtonElement;
    expeditedCard.click();
    fixture.detectChanges();

    const breakdownPanel = fixture.nativeElement.querySelector('[data-testid="breakdown-panel"]');
    expect(breakdownPanel.textContent).toContain('Expedited');
    expect(breakdownPanel.textContent).toContain('$507.00');
  }));

  it('renders API 422 field errors against the corresponding input field', fakeAsync(() => {
    fixture.detectChanges();
    tick(350);

    const err422 = new HttpErrorResponse({
      status: 422,
      error: {
        errors: [{ field: 'dimensionsMm.length', message: 'Exceeds maximum length of 400 mm.' }],
      },
    });
    quoteServiceSpy.getQuote.and.callFake(() => {
      const s = new Subject<QuoteResponse>();
      s.error(err422);
      return s.asObservable();
    });

    component.form.get('dimensionsMm.length')?.setValue(500);
    tick(350);
    fixture.detectChanges();

    const lengthErr = fixture.nativeElement.querySelector('[data-testid="error-length"]');
    expect(lengthErr).toBeTruthy();
    expect(lengthErr.textContent).toContain('Exceeds maximum length of 400 mm.');
  }));

  it('shows price-break nudge and updates quantity when clicked', fakeAsync(() => {
    quoteServiceSpy.getQuote.and.returnValue(of(makeQuoteResponse(152.4, true)));
    fixture.detectChanges();
    tick(350);
    fixture.detectChanges();

    const nudgeEl = fixture.nativeElement.querySelector('[data-testid="price-nudge"]');
    expect(nudgeEl).toBeTruthy();

    const applyBtn = fixture.nativeElement.querySelector('[data-testid="apply-nudge-btn"]') as HTMLButtonElement;
    applyBtn.click();
    expect(component.form.get('quantity')?.value).toBe(10);
    tick(350);
  }));

  it('restores form configuration and selected lead time from URL query params', fakeAsync(() => {
    const route = TestBed.inject(ActivatedRoute) as unknown as {
      snapshot: { queryParams: Record<string, string> };
    };
    route.snapshot.queryParams = {
      material: 'stainless-304',
      l: '100',
      w: '80',
      h: '30',
      qty: '12',
      lt: 'economy',
    };

    const restoredFixture = TestBed.createComponent(QuotePageComponent);
    const restoredComponent = restoredFixture.componentInstance;
    restoredFixture.detectChanges();
    tick(350);
    restoredFixture.detectChanges();

    expect(restoredComponent.form.get('material')?.value).toBe('stainless-304');
    expect(restoredComponent.form.get('dimensionsMm.length')?.value).toBe(100);
    expect(restoredComponent.form.get('quantity')?.value).toBe(12);
    expect(restoredComponent.selectedLeadTime()).toBe('economy');
  }));

  it('clears stale quote results when form becomes invalid', fakeAsync(() => {
    fixture.detectChanges();
    tick(350);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="lead-card-standard"]')).toBeTruthy();

    component.form.get('quantity')?.setValue(0);
    tick(350);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[data-testid="lead-card-standard"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="quote-empty"]')).toBeTruthy();
  }));

  it('shows general error banner and retries on network/500 failure', fakeAsync(() => {
    let attempts = 0;
    quoteServiceSpy.getQuote.and.callFake(() => {
      attempts++;
      if (attempts === 1) {
        const s = new Subject<QuoteResponse>();
        s.error(new HttpErrorResponse({ status: 500, statusText: 'Server Error' }));
        return s.asObservable();
      }
      return of(makeQuoteResponse(338));
    });

    fixture.detectChanges();
    tick(350);
    fixture.detectChanges();

    const errBanner = fixture.nativeElement.querySelector('[data-testid="general-error"]');
    expect(errBanner).toBeTruthy();

    const retryBtn = errBanner.querySelector('button') as HTMLButtonElement;
    retryBtn.click();
    tick();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[data-testid="general-error"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="lead-card-standard"]')).toBeTruthy();
  }));

  it('shows error state and retries when catalogue fails to load', fakeAsync(() => {
    let calls = 0;
    catalogueServiceSpy.getCatalogue.and.callFake(() => {
      calls++;
      if (calls === 1) {
        const s = new Subject<CatalogueResponse>();
        s.error(new HttpErrorResponse({ status: 0 }));
        return s.asObservable();
      }
      return of(MOCK_CATALOGUE);
    });

    fixture.detectChanges();
    expect(component.catalogueError()).toBeTruthy();

    const retryBtn = fixture.nativeElement.querySelector('.retry-btn') as HTMLButtonElement;
    retryBtn.click();
    tick(350);
    fixture.detectChanges();

    expect(component.catalogueError()).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="lead-card-standard"]')).toBeTruthy();
  }));
});
