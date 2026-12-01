import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { QuoteRequest, QuoteResponse } from '../models/quote.model';
import { environment } from '../../../environments/environment';

@Injectable({ providedIn: 'root' })
export class QuoteService {
  private readonly url = `${environment.apiUrl}/quote`;

  constructor(private http: HttpClient) {}

  /**
   * Post a quote request and return the observable.
   * Out-of-order protection is handled by the caller using switchMap,
   * which cancels the previous in-flight request automatically.
   */
  getQuote(request: QuoteRequest): Observable<QuoteResponse> {
    return this.http.post<QuoteResponse>(this.url, request);
  }
}
