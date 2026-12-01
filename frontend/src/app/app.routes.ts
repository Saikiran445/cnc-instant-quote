import { Routes } from '@angular/router';
import { QuotePageComponent } from './features/quote/quote-page/quote-page.component';

export const routes: Routes = [
  { path: '', component: QuotePageComponent },
  { path: '**', redirectTo: '' },
];
