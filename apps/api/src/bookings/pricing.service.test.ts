import { describe, expect, it } from 'vitest';
import type { Coupon } from '../generated/prisma/client.js';
import { couponStatus, discountFor } from './pricing.service.js';

const coupon = (p: Partial<Coupon> = {}): Coupon => ({
  id: 'c',
  code: 'X',
  type: 'PERCENT',
  value: 10,
  maxUses: null,
  usedCount: 0,
  minSubtotal: null,
  expiresAt: null,
  isActive: true,
  createdAt: new Date(),
  updatedAt: new Date(),
  ...p,
});
const now = new Date('2026-11-29T10:00:00Z');

describe('couponStatus', () => {
  it('applies a valid coupon', () => expect(couponStatus(coupon(), 1000, now)).toBe('APPLIED'));
  it('rejects unknown or inactive', () => {
    expect(couponStatus(null, 1000, now)).toBe('INVALID');
    expect(couponStatus(coupon({ isActive: false }), 1000, now)).toBe('INVALID');
  });
  it('rejects expired', () =>
    expect(couponStatus(coupon({ expiresAt: new Date('2026-11-01') }), 1000, now)).toBe('EXPIRED'));
  it('rejects used up', () =>
    expect(couponStatus(coupon({ maxUses: 5, usedCount: 5 }), 1000, now)).toBe('EXHAUSTED'));
  it('enforces the minimum subtotal', () =>
    expect(couponStatus(coupon({ minSubtotal: 5000 }), 1000, now)).toBe('MIN_SUBTOTAL'));
});

describe('discountFor', () => {
  it('computes percentages and fixed amounts, capped at the subtotal', () => {
    expect(discountFor({ type: 'PERCENT', value: 10 }, 33300)).toBe(3330);
    expect(discountFor({ type: 'FIXED', value: 5000 }, 33300)).toBe(5000);
    expect(discountFor({ type: 'FIXED', value: 50000 }, 33300)).toBe(33300);
  });
});
