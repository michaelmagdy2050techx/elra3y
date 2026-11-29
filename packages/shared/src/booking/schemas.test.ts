import { describe, expect, it } from 'vitest';
import { BOOKING_TRANSITIONS, bookingCreateSchema } from './schemas.js';

const base = {
  items: [{ type: 'test', id: 't1' }],
  location: { type: 'BRANCH', branchId: 'b1' },
  slotStart: '2026-12-01T07:00:00.000Z',
  patient: { fullName: 'سارة علي', phone: '01012345678', forSelf: true },
  acceptPrivacyPolicy: true,
};

describe('bookingCreateSchema', () => {
  it('accepts a minimal booking and normalizes the phone', () => {
    expect(bookingCreateSchema.parse(base).patient.phone).toBe('+201012345678');
  });

  it('requires a relation when booking for a family member', () => {
    const r = bookingCreateSchema.safeParse({
      ...base,
      patient: { ...base.patient, forSelf: false },
    });
    expect(r.success).toBe(false);
  });

  it('requires an address for home visits', () => {
    const r = bookingCreateSchema.safeParse({
      ...base,
      location: { type: 'HOME', zoneId: 'z1', address: '' },
    });
    expect(r.success).toBe(false);
  });

  it('requires at least one item and privacy consent', () => {
    expect(bookingCreateSchema.safeParse({ ...base, items: [] }).success).toBe(false);
    expect(bookingCreateSchema.safeParse({ ...base, acceptPrivacyPolicy: false }).success).toBe(
      false,
    );
  });
});

describe('BOOKING_TRANSITIONS', () => {
  it('follows the lab workflow and ends at delivered or cancelled', () => {
    expect(BOOKING_TRANSITIONS.NEW).toContain('CONFIRMED');
    expect(BOOKING_TRANSITIONS.IN_LAB).toEqual(['RESULT_READY']);
    expect(BOOKING_TRANSITIONS.DELIVERED).toEqual([]);
  });
});
