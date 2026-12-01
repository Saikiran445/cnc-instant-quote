import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, shareReplay } from 'rxjs';
import { CatalogueResponse } from '../models/catalogue.model';
import { environment } from '../../../environments/environment';

@Injectable({ providedIn: 'root' })
export class CatalogueService {
  private readonly url = `${environment.apiUrl}/catalogue`;
  // Cache the catalogue for the life of the app — it never changes at runtime
  private catalogue$: Observable<CatalogueResponse> | null = null;

  constructor(private http: HttpClient) {}

  getCatalogue(): Observable<CatalogueResponse> {
    if (!this.catalogue$) {
      this.catalogue$ = this.http
        .get<CatalogueResponse>(this.url)
        .pipe(shareReplay(1));
    }
    return this.catalogue$;
  }
}
