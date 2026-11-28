import { describe, expect, it } from 'vitest';
import {
  ageInDays,
  computeNumericFlag,
  pickReferenceRange,
  type ReferenceRangeLike,
} from './reference-range.js';

const r = (p: Partial<ReferenceRangeLike>): ReferenceRangeLike => ({
  unit: 'g/dL',
  sex: null,
  ageMinDays: null,
  ageMaxDays: null,
  low: null,
  high: null,
  ...p,
});

describe('pickReferenceRange', () => {
  const general = r({ low: 12, high: 17 });
  const male = r({ sex: 'MALE', low: 13.5, high: 17.5 });
  const female = r({ sex: 'FEMALE', low: 12, high: 15.5 });
  const child = r({ ageMinDays: 0, ageMaxDays: 12 * 365, low: 11, high: 14.5 });
  const otherUnit = r({ unit: 'mmol/L', low: 7, high: 11 });
  const ranges = [general, male, female, child, otherUnit];

  it('prefers sex-specific range', () => {
    expect(pickReferenceRange(ranges, 'g/dL', { sex: 'MALE', ageDays: 30 * 365 })).toBe(male);
    expect(pickReferenceRange(ranges, 'g/dL', { sex: 'FEMALE', ageDays: 30 * 365 })).toBe(female);
  });

  it('uses age range for a child of unknown sex', () => {
    expect(pickReferenceRange(ranges, 'g/dL', { sex: null, ageDays: 5 * 365 })).toBe(child);
  });

  it('falls back to the general range', () => {
    expect(pickReferenceRange(ranges, 'g/dL', { sex: null, ageDays: null })).toBe(general);
  });

  it('never mixes units', () => {
    expect(pickReferenceRange(ranges, 'mmol/L', { sex: 'MALE', ageDays: null })).toBe(otherUnit);
    expect(pickReferenceRange(ranges, 'mg/dL', { sex: 'MALE', ageDays: null })).toBeNull();
  });
});

describe('computeNumericFlag', () => {
  it.each([
    [5, 10, 20, 'LOW'],
    [10, 10, 20, 'NORMAL'],
    [20, 10, 20, 'NORMAL'],
    [21, 10, 20, 'HIGH'],
    [250, null, 200, 'HIGH'],
    [35, 40, null, 'LOW'],
  ] as const)('value %s in [%s, %s] → %s', (v, lo, hi, flag) => {
    expect(computeNumericFlag(v, lo, hi)).toBe(flag);
  });

  it('returns null without a range', () => {
    expect(computeNumericFlag(5, null, null)).toBeNull();
  });
});

describe('ageInDays', () => {
  it('computes whole days', () => {
    expect(ageInDays(new Date('2020-01-01'), new Date('2020-01-11'))).toBe(10);
    expect(ageInDays(null, new Date())).toBeNull();
  });
});
