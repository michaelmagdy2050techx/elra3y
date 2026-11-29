import { describe, expect, it } from 'vitest';
import { addDays, formatArabicDateTime, fromZoned, toZoned } from './zoned.js';

describe('Cairo time conversion', () => {
  it('handles summer time (UTC+3)', () => {
    expect(fromZoned('2026-07-01', '09:00').toISOString()).toBe('2026-07-01T06:00:00.000Z');
  });

  it('handles winter time (UTC+2)', () => {
    expect(fromZoned('2026-12-01', '09:00').toISOString()).toBe('2026-12-01T07:00:00.000Z');
  });

  it('round-trips and reports the local weekday', () => {
    const at = fromZoned('2026-11-29', '23:30');
    expect(toZoned(at)).toMatchObject({ date: '2026-11-29', time: '23:30', weekday: 0 });
  });

  it('adds days across months', () => {
    expect(addDays('2026-11-29', 3)).toBe('2026-12-02');
  });

  it('formats dates in Arabic', () => {
    expect(formatArabicDateTime(fromZoned('2026-11-29', '09:00'))).toContain('نوفمبر');
  });
});
