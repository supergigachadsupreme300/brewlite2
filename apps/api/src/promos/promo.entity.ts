export interface PromoCode {
  code: string;
  type: 'fixed' | 'percent';
  value: number;
  maxDiscount?: number;
  createdAt: string;
  expiresAt?: string;
}