import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { LeadTimeResult } from '../../../core/models/quote.model';

@Component({
  selector: 'app-breakdown-panel',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './breakdown-panel.component.html',
  styleUrl: './breakdown-panel.component.css',
})
export class BreakdownPanelComponent {
  @Input({ required: true }) selectedResult!: LeadTimeResult;
  @Input() quantity = 1;
  @Input() isLoading = false;
}
