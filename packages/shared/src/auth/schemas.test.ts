import { describe, expect, it } from 'vitest';
import { patientOtpVerifySchema, staffLoginSchema } from './schemas.js';

describe('patientOtpVerifySchema', () => {
  it('requires privacy consent', () => {
    const r = patientOtpVerifySchema.safeParse({ phone: '01012345678', code: '123456' });
    expect(r.success).toBe(false);
  });

  it('normalizes phone', () => {
    const r = patientOtpVerifySchema.parse({
      phone: '01012345678',
      code: '123456',
      acceptPrivacyPolicy: true,
    });
    expect(r.phone).toBe('+201012345678');
  });

  it('rejects non-6-digit codes', () => {
    const r = patientOtpVerifySchema.safeParse({
      phone: '01012345678',
      code: '12345a',
      acceptPrivacyPolicy: true,
    });
    expect(r.success).toBe(false);
  });
});

describe('staffLoginSchema', () => {
  it('lowercases email', () => {
    expect(staffLoginSchema.parse({ email: ' Admin@X.Com ', password: 'x' }).email).toBe(
      'admin@x.com',
    );
  });
});
