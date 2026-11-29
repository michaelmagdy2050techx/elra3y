import { describe, expect, it } from 'vitest';
import {
  branchUpdateSchema,
  couponInputSchema,
  labTestUpdateSchema,
  weeklyHoursSchema,
} from './schemas.js';

describe('update schemas', () => {
  it('do not inject defaults for fields that were not sent', () => {
    expect(labTestUpdateSchema.parse({ price: 100 })).toEqual({ price: 100 });
    expect(branchUpdateSchema.parse({ address: 'عنوان' })).toEqual({ address: 'عنوان' });
  });

  it('still validate the fields that were sent', () => {
    expect(labTestUpdateSchema.safeParse({ price: -1 }).success).toBe(false);
    expect(labTestUpdateSchema.parse({ code: 'hb' })).toEqual({ code: 'HB' });
  });
});

describe('couponInputSchema', () => {
  it('caps percentages at 100', () => {
    expect(couponInputSchema.safeParse({ code: 'ABC', type: 'PERCENT', value: 101 }).success).toBe(
      false,
    );
    expect(couponInputSchema.safeParse({ code: 'ABC', type: 'FIXED', value: 10100 }).success).toBe(
      true,
    );
  });
});

describe('weeklyHoursSchema', () => {
  it('rejects closing before opening and duplicate days', () => {
    const day = { weekday: 1, opensAt: '08:00', closesAt: '20:00', capacityPerHour: 3 };
    expect(weeklyHoursSchema.safeParse({ hours: [day] }).success).toBe(true);
    expect(weeklyHoursSchema.safeParse({ hours: [{ ...day, closesAt: '07:00' }] }).success).toBe(
      false,
    );
    expect(weeklyHoursSchema.safeParse({ hours: [day, day] }).success).toBe(false);
    expect(weeklyHoursSchema.safeParse({ hours: [{ ...day, opensAt: '25:00' }] }).success).toBe(
      false,
    );
  });
});
