export interface Breakdown {
  volumeCm3: number;
  perPartMaterialCost: number;
  machiningCostPerPart: number;
  rawPerPartCost: number;
  rawPartsCost: number;
  quantityDiscountPct: number;
  discountAmount: number;
  discountedPerPartCost: number;
  partsCost: number;
  setupFee: number;
  subtotal: number;
  leadTimeMultiplier: number;
  total: number;
  unitPrice: number;
}

export interface LeadTimeResult {
  leadTime: string;
  label: string;
  deliveryDays: number;
  deliveryDate: string;
  multiplier: number;
  breakdown: Breakdown;
}

export interface PriceBreakNudge {
  targetQuantity: number;
  additionalUnits: number;
  nextDiscountPct: number;
  discountedPerPartCost: number;
  standardUnitPrice: number;
}

export interface QuoteResponse {
  results: LeadTimeResult[];
  priceBreakNudge: PriceBreakNudge | null;
}

export interface QuoteRequest {
  material: string;
  quantity: number;
  dimensionsMm: {
    length: number;
    width: number;
    height: number;
  };
}

export interface FieldError {
  field: string;
  message: string;
}

export interface ApiErrorResponse {
  errors: FieldError[];
}
