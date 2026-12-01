// Core data models matching the backend API contract

export interface Material {
  code: string;
  label: string;
  costPerCm3: number;
}

export interface LeadTimeInfo {
  option: string;
  label: string;
  multiplier: number;
  deliveryDays: number;
}

export interface MaxSizeMm {
  length: number;
  width: number;
  height: number;
}

export interface DiscountTier {
  minQuantity: number;
  discountPct: number;
}

export interface CatalogueResponse {
  materials: Material[];
  leadTimes: LeadTimeInfo[];
  maxSizeMm: MaxSizeMm;
  discountTiers: DiscountTier[];
}
