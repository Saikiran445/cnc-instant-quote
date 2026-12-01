import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  AbstractControl,
  FormBuilder,
  FormGroup,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import {
  EMPTY,
  Subject,
  catchError,
  debounceTime,
  finalize,
  merge,
  of,
  switchMap,
  takeUntil,
  tap,
} from 'rxjs';

import { CatalogueService } from '../../../core/services/catalogue.service';
import { QuoteService } from '../../../core/services/quote.service';
import { CatalogueResponse, DiscountTier, Material, MaxSizeMm } from '../../../core/models/catalogue.model';
import {
  ApiErrorResponse,
  LeadTimeResult,
  QuoteRequest,
  QuoteResponse,
} from '../../../core/models/quote.model';
import { QuoteFormComponent } from '../quote-form/quote-form.component';
import { LeadTimeCardsComponent } from '../lead-time-cards/lead-time-cards.component';
import { BreakdownPanelComponent } from '../breakdown-panel/breakdown-panel.component';
import { PriceNudgeComponent } from '../price-nudge/price-nudge.component';

function integerValidator(control: AbstractControl): ValidationErrors | null {
  const val = control.value;
  if (val === null || val === undefined || val === '') {
    return null;
  }
  return Number.isInteger(Number(val)) ? null : { notInteger: true };
}

function positiveNumberValidator(control: AbstractControl): ValidationErrors | null {
  const val = control.value;
  if (val === null || val === undefined || val === '') {
    return null;
  }
  const num = Number(val);
  return Number.isFinite(num) && num > 0 ? null : { notPositive: true };
}

@Component({
  selector: 'app-quote-page',
  standalone: true,
  imports: [
    CommonModule,
    QuoteFormComponent,
    LeadTimeCardsComponent,
    BreakdownPanelComponent,
    PriceNudgeComponent,
  ],
  templateUrl: './quote-page.component.html',
  styleUrl: './quote-page.component.css',
})
export class QuotePageComponent implements OnInit, OnDestroy {
  private readonly fb = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly catalogueService = inject(CatalogueService);
  private readonly quoteService = inject(QuoteService);

  private readonly destroy$ = new Subject<void>();
  private readonly manualRetry$ = new Subject<void>();

  /** Monotonically increasing edit counter to prevent any stale response from displaying */
  private latestEditSeq = 0;
  private lastQuotedPayloadKey: string | null = null;

  // State signals
  readonly materials = signal<Material[]>([]);
  readonly maxSizeMm = signal<MaxSizeMm | null>(null);
  readonly discountTiers = signal<DiscountTier[]>([]);
  private hasExplicitMaterialParam = false;
  readonly catalogueLoading = signal<boolean>(true);
  readonly catalogueError = signal<string | null>(null);

  readonly isQuoting = signal<boolean>(false);
  readonly quoteResponse = signal<QuoteResponse | null>(null);
  readonly quotedQuantity = signal<number>(25);
  readonly selectedLeadTime = signal<string>('standard');
  readonly apiFieldErrors = signal<Record<string, string>>({});
  readonly hasApiFieldErrors = computed<boolean>(
    () => Object.keys(this.apiFieldErrors()).length > 0
  );
  readonly generalError = signal<string | null>(null);

  readonly selectedResult = computed<LeadTimeResult | null>(() => {
    const resp = this.quoteResponse();
    if (!resp || resp.results.length === 0) {
      return null;
    }
    const chosen = this.selectedLeadTime();
    return resp.results.find((r) => r.leadTime === chosen) ?? resp.results[0];
  });

  form!: FormGroup;

  ngOnInit(): void {
    const params = this.route.snapshot.queryParams;

    this.hasExplicitMaterialParam =
      typeof params['material'] === 'string' && params['material'].length > 0;
    const initialMaterial = this.hasExplicitMaterialParam
      ? params['material']
      : 'aluminium-6061';
    const initialLength = this.parsePositiveParam(params['l'], 50);
    const initialWidth = this.parsePositiveParam(params['w'], 40);
    const initialHeight = this.parsePositiveParam(params['h'], 20);
    const initialQty = this.parsePositiveParam(params['qty'], 25);

    if (typeof params['lt'] === 'string' && params['lt']) {
      this.selectedLeadTime.set(params['lt']);
    }

    this.form = this.fb.group({
      material: [initialMaterial, [Validators.required]],
      dimensionsMm: this.fb.group({
        length: [initialLength, [Validators.required, positiveNumberValidator]],
        width: [initialWidth, [Validators.required, positiveNumberValidator]],
        height: [initialHeight, [Validators.required, positiveNumberValidator]],
      }),
      quantity: [initialQty, [Validators.required, Validators.min(1), integerValidator]],
    });

    this.loadCatalogue();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  loadCatalogue(): void {
    this.catalogueLoading.set(true);
    this.catalogueError.set(null);

    this.catalogueService
      .getCatalogue()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (catalogue: CatalogueResponse) => {
          this.materials.set(catalogue.materials);
          this.maxSizeMm.set(catalogue.maxSizeMm);
          this.discountTiers.set(catalogue.discountTiers);
          if (
            !this.hasExplicitMaterialParam &&
            catalogue.materials.length > 0 &&
            !catalogue.materials.some((m) => m.code === this.form.get('material')?.value)
          ) {
            this.form.get('material')?.setValue(catalogue.materials[0].code);
          }
          const validOptions = new Set(catalogue.leadTimes.map((lt) => lt.option));
          if (!validOptions.has(this.selectedLeadTime())) {
            this.selectedLeadTime.set(
              validOptions.has('standard') ? 'standard' : (catalogue.leadTimes[0]?.option ?? 'standard')
            );
          }
          this.catalogueLoading.set(false);
          this.startLiveQuoting();
        },
        error: () => {
          this.catalogueLoading.set(false);
          this.catalogueError.set(
            'Could not load the material catalogue. Please check that the API server is running.'
          );
        },
      });
  }

  onSelectLeadTime(option: string): void {
    this.selectedLeadTime.set(option);
    this.syncUrlParams();
  }

  onApplyNudge(targetQty: number): void {
    this.form.get('quantity')?.setValue(targetQty);
    this.form.get('quantity')?.markAsDirty();
  }

  retryQuote(): void {
    this.lastQuotedPayloadKey = null;
    this.manualRetry$.next();
  }

  private startLiveQuoting(): void {
    const initial$ = of(this.form.getRawValue());
    const edits$ = this.form.valueChanges.pipe(
      tap(() => {
        this.latestEditSeq++;
        this.apiFieldErrors.set({});
        this.generalError.set(null);
        if (this.form.invalid) {
          this.isQuoting.set(false);
          this.quoteResponse.set(null);
          this.lastQuotedPayloadKey = null;
        }
      }),
      debounceTime(350)
    );

    merge(initial$, edits$)
      .pipe(
        switchMap(() => this.executeQuoteIfValid()),
        takeUntil(this.destroy$)
      )
      .subscribe();

    this.manualRetry$
      .pipe(
        tap(() => {
          this.latestEditSeq++;
          this.apiFieldErrors.set({});
          this.generalError.set(null);
        }),
        switchMap(() => this.executeQuoteIfValid()),
        takeUntil(this.destroy$)
      )
      .subscribe();
  }

  private executeQuoteIfValid() {
    if (this.form.invalid) {
      this.isQuoting.set(false);
      this.quoteResponse.set(null);
      return EMPTY;
    }

    const payload = this.buildPayload();
    const payloadKey = JSON.stringify(payload);
    const requestSeq = this.latestEditSeq;

    // Avoid redundant request when key hasn't changed and we already hold its response
    if (
      payloadKey === this.lastQuotedPayloadKey &&
      this.quoteResponse() !== null
    ) {
      return EMPTY;
    }

    this.syncUrlParams();
    this.isQuoting.set(true);

    return this.quoteService.getQuote(payload).pipe(
      tap((response: QuoteResponse) => {
        // Guard against out-of-order responses or edits made during debounce/flight
        if (requestSeq !== this.latestEditSeq) {
          return;
        }
        this.lastQuotedPayloadKey = payloadKey;
        this.quotedQuantity.set(payload.quantity);
        this.quoteResponse.set(response);
        this.apiFieldErrors.set({});
        this.generalError.set(null);
      }),
      catchError((err: unknown) => {
        if (requestSeq !== this.latestEditSeq) {
          return EMPTY;
        }
        this.quoteResponse.set(null);
        this.lastQuotedPayloadKey = null;
        this.handleQuoteError(err);
        return EMPTY;
      }),
      finalize(() => {
        if (requestSeq === this.latestEditSeq) {
          this.isQuoting.set(false);
        }
      })
    );
  }

  private handleQuoteError(err: unknown): void {
    if (err instanceof HttpErrorResponse && err.status === 422) {
      const body = err.error as ApiErrorResponse | null;
      if (body?.errors?.length) {
        const leafFields = new Set([
          'material',
          'dimensionsMm.length',
          'dimensionsMm.width',
          'dimensionsMm.height',
          'quantity',
        ]);
        const fieldMap: Record<string, string> = {};
        const unmatched: string[] = [];

        for (const item of body.errors) {
          if (leafFields.has(item.field)) {
            fieldMap[item.field] = item.message;
          } else {
            unmatched.push(`${item.field}: ${item.message}`);
          }
        }

        this.apiFieldErrors.set(fieldMap);
        if (unmatched.length > 0) {
          this.generalError.set(unmatched.join(' '));
        }
        return;
      }
    }

    this.generalError.set(
      'Unable to calculate quote right now. Please try again.'
    );
  }

  private buildPayload(): QuoteRequest {
    const raw = this.form.getRawValue();
    return {
      material: String(raw.material),
      quantity: Number(raw.quantity),
      dimensionsMm: {
        length: Number(raw.dimensionsMm.length),
        width: Number(raw.dimensionsMm.width),
        height: Number(raw.dimensionsMm.height),
      },
    };
  }

  private syncUrlParams(): void {
    const raw = this.form.getRawValue();
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        material: raw.material || null,
        l: raw.dimensionsMm?.length ?? null,
        w: raw.dimensionsMm?.width ?? null,
        h: raw.dimensionsMm?.height ?? null,
        qty: raw.quantity ?? null,
        lt: this.selectedLeadTime() || null,
      },
      replaceUrl: true,
    });
  }

  private parsePositiveParam(value: unknown, fallback: number): number {
    if (value === undefined || value === null || value === '') {
      return fallback;
    }
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
  }
}
