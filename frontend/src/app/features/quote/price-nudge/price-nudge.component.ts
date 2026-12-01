import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { PriceBreakNudge } from '../../../core/models/quote.model';

@Component({
  selector: 'app-price-nudge',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './price-nudge.component.html',
  styleUrl: './price-nudge.component.css',
})
export class PriceNudgeComponent {
  @Input({ required: true }) nudge!: PriceBreakNudge;
  @Output() applyQuantity = new EventEmitter<number>();

  onApply(): void {
    this.applyQuantity.emit(this.nudge.targetQuantity);
  }
}
