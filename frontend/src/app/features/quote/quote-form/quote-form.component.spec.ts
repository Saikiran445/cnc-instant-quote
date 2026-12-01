import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { QuoteFormComponent } from './quote-form.component';

describe('QuoteFormComponent', () => {
  let fixture: ComponentFixture<QuoteFormComponent>;
  let component: QuoteFormComponent;
  let form: FormGroup;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [QuoteFormComponent],
    }).compileComponents();

    form = new FormGroup({
      material: new FormControl('aluminium-6061', [Validators.required]),
      dimensionsMm: new FormGroup({
        length: new FormControl(50, [Validators.required, Validators.min(0.01)]),
        width: new FormControl(40, [Validators.required, Validators.min(0.01)]),
        height: new FormControl(20, [Validators.required, Validators.min(0.01)]),
      }),
      quantity: new FormControl(25, [Validators.required, Validators.min(1)]),
    });

    fixture = TestBed.createComponent(QuoteFormComponent);
    component = fixture.componentInstance;
    component.form = form;
    component.materials = [
      { code: 'aluminium-6061', label: 'Aluminium 6061', costPerCm3: 0.12 },
    ];
    component.maxSizeMm = { length: 400, width: 400, height: 150 };
    component.discountTiers = [
      { minQuantity: 1, discountPct: 0 },
      { minQuantity: 10, discountPct: 10 },
      { minQuantity: 100, discountPct: 20 },
    ];
    fixture.detectChanges();
  });

  it('formats dynamic discount hint from catalogue discount tiers', () => {
    expect(component.discountHint).toBe('10% off at 10+ · 20% off at 100+');
  });

  it('displays validation error when dimension has notPositive error', () => {
    const lengthCtrl = form.get('dimensionsMm.length')!;
    lengthCtrl.setErrors({ notPositive: true });
    lengthCtrl.markAsTouched();
    fixture.detectChanges();

    const errorEl = fixture.nativeElement.querySelector('[data-testid="error-length"]');
    expect(errorEl).toBeTruthy();
    expect(errorEl.textContent).toContain('Must be greater than 0.');
  });

  it('displays client-side validation error when length is <= 0 and touched', () => {
    const lengthCtrl = form.get('dimensionsMm.length')!;
    lengthCtrl.setValue(0);
    lengthCtrl.markAsTouched();
    fixture.detectChanges();

    const errorEl = fixture.nativeElement.querySelector('[data-testid="error-length"]');
    expect(errorEl).toBeTruthy();
    expect(errorEl.textContent).toContain('Must be greater than 0.');
  });

  it('displays client-side required error when quantity is cleared', () => {
    const qtyCtrl = form.get('quantity')!;
    qtyCtrl.setValue(null);
    qtyCtrl.markAsDirty();
    fixture.detectChanges();

    const errorEl = fixture.nativeElement.querySelector('[data-testid="error-quantity"]');
    expect(errorEl).toBeTruthy();
    expect(errorEl.textContent).toContain('This field is required.');
  });

  it('displays API error directly against the matching field', () => {
    component.apiFieldErrors = {
      'dimensionsMm.height': 'Exceeds maximum height of 150 mm.',
    };
    fixture.detectChanges();

    const errorEl = fixture.nativeElement.querySelector('[data-testid="error-height"]');
    expect(errorEl).toBeTruthy();
    expect(errorEl.textContent).toContain('Exceeds maximum height of 150 mm.');
  });

  it('displays min-1 and whole-number validation messages for quantity', () => {
    const qtyCtrl = form.get('quantity')!;
    qtyCtrl.setValue(0);
    qtyCtrl.markAsTouched();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="error-quantity"]').textContent).toContain('Must be at least 1.');

    qtyCtrl.setErrors({ notInteger: true });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="error-quantity"]').textContent).toContain('Must be a whole number.');
  });
});
