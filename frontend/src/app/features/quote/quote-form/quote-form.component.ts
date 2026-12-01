import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormGroup, ReactiveFormsModule } from '@angular/forms';
import { DiscountTier, Material, MaxSizeMm } from '../../../core/models/catalogue.model';

@Component({
  selector: 'app-quote-form',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './quote-form.component.html',
  styleUrl: './quote-form.component.css',
})
export class QuoteFormComponent {
  @Input({ required: true }) form!: FormGroup;
  @Input() materials: Material[] = [];
  @Input() maxSizeMm: MaxSizeMm | null = null;
  @Input() discountTiers: DiscountTier[] = [];
  @Input() apiFieldErrors: Record<string, string> = {};

  get discountHint(): string {
    return this.discountTiers
      .filter((t) => t.discountPct > 0)
      .map((t) => `${t.discountPct}% off at ${t.minQuantity}+`)
      .join(' · ');
  }

  get dimensionsGroup(): FormGroup {
    return this.form.get('dimensionsMm') as FormGroup;
  }

  getError(controlPath: string): string | null {
    // Prefer API error if present for this field
    if (this.apiFieldErrors[controlPath]) {
      return this.apiFieldErrors[controlPath];
    }

    const control = this.form.get(controlPath);
    if (!control || !control.errors || (!control.dirty && !control.touched)) {
      return null;
    }

    if (control.errors['required']) {
      return 'This field is required.';
    }
    if (control.errors['notPositive']) {
      return 'Must be greater than 0.';
    }
    if (control.errors['min']) {
      const minVal = control.errors['min'].min;
      return minVal === 1 ? 'Must be at least 1.' : 'Must be greater than 0.';
    }
    if (control.errors['notInteger']) {
      return 'Must be a whole number.';
    }
    return 'Invalid value.';
  }

  hasError(controlPath: string): boolean {
    return this.getError(controlPath) !== null;
  }
}
