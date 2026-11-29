import { describe, expect, it } from 'vitest';
import { maskPhone, resultValuesSchema, trackRequestSchema } from './schemas.js';

describe('results schemas', () => {
  it('requires a numeric or text value', () => {
    expect(resultValuesSchema.safeParse({ values: [{ testId: 't' }] }).success).toBe(false);
    expect(
      resultValuesSchema.safeParse({ values: [{ testId: 't', valueNumeric: 0 }] }).success,
    ).toBe(true);
    expect(
      resultValuesSchema.safeParse({ values: [{ testId: 't', valueText: 'Negative' }] }).success,
    ).toBe(true);
  });

  it('normalizes booking codes', () => {
    expect(trackRequestSchema.parse({ code: ' rs-26-000123 ' }).code).toBe('RS-26-000123');
    expect(trackRequestSchema.safeParse({ code: '123' }).success).toBe(false);
  });

  it('masks phone numbers', () => {
    expect(maskPhone('+201012345678')).toBe('+2010•••••678');
  });
});
