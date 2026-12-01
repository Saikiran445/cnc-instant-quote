import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { QuoteService } from './quote.service';
import { QuoteRequest, QuoteResponse } from '../models/quote.model';
import { environment } from '../../../environments/environment';

describe('QuoteService', () => {
  let service: QuoteService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(QuoteService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('posts quote payload to /api/quote', () => {
    const payload: QuoteRequest = {
      material: 'aluminium-6061',
      quantity: 25,
      dimensionsMm: { length: 50, width: 40, height: 20 },
    };
    const mockResp: QuoteResponse = { results: [], priceBreakNudge: null };

    let actual: QuoteResponse | undefined;
    service.getQuote(payload).subscribe((res) => (actual = res));

    const req = httpMock.expectOne(`${environment.apiUrl}/quote`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(payload);
    req.flush(mockResp);

    expect(actual).toEqual(mockResp);
  });
});
