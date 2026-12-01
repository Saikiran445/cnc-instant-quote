import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { LeadTimeResult } from '../../../core/models/quote.model';

@Component({
  selector: 'app-lead-time-cards',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './lead-time-cards.component.html',
  styleUrl: './lead-time-cards.component.css',
})
export class LeadTimeCardsComponent {
  @Input() results: LeadTimeResult[] = [];
  @Input() selectedOption = 'standard';
  @Input() isLoading = false;
  @Output() selectOption = new EventEmitter<string>();

  onSelect(option: string): void {
    this.selectOption.emit(option);
  }
}
