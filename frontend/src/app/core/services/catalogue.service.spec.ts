import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { CatalogueService } from './catalogue.service';
import { CatalogueResponse } from '../models/catalogue.model';
import { environment } from '../../../environments/environment';

describe('CatalogueService', () => {
  let service: CatalogueService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(CatalogueService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('fetches and caches the catalogue via shareReplay(1)', () => {
    const mockResp: CatalogueResponse = {
      materials: [{ code: 'aluminium-6061', label: 'Aluminium 6061', costPerCm3: 0.12 }],
      leadTimes: [{ option: 'standard', label: 'Standard', multiplier: 1.0, deliveryDays: 5 }],
      maxSizeMm: { length: 400, width: 400, height: 150 },
      discountTiers: [{ minQuantity: 1, discountPct: 0 }],
    };

    let firstResult: CatalogueResponse | undefined;
    let secondResult: CatalogueResponse | undefined;

    service.getCatalogue().subscribe((res) => (firstResult = res));
    service.getCatalogue().subscribe((res) => (secondResult = res));

    const req = httpMock.expectOne(`${environment.apiUrl}/catalogue`);
    expect(req.request.method).toBe('GET');
    req.flush(mockResp);

    expect(firstResult).toEqual(mockResp);
    expect(secondResult).toEqual(mockResp);
  });
});
