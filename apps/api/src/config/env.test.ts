import { describe, expect, it } from 'vitest';
import { loadEnv } from './env.js';

const base = {
  DATABASE_URL: 'postgresql://x',
  JWT_ACCESS_SECRET: 'a'.repeat(32),
  JWT_REFRESH_SECRET: 'b'.repeat(32),
  OTP_SECRET: 'c'.repeat(32),
  S3_BUCKET: 'bucket',
  S3_ACCESS_KEY_ID: 'key',
  S3_SECRET_ACCESS_KEY: 'secret',
  FILE_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
};

describe('loadEnv', () => {
  it('applies development defaults', () => {
    const env = loadEnv(base);
    expect(env.API_PORT).toBe(4000);
    expect(env.OTP_MODE).toBe('fixed');
    expect(env.COOKIE_SECURE).toBe(false);
  });

  it('requires secrets of sufficient length', () => {
    expect(() => loadEnv({ ...base, JWT_ACCESS_SECRET: 'short' })).toThrow(/JWT_ACCESS_SECRET/);
    expect(() => loadEnv({ DATABASE_URL: 'x' })).toThrow(/OTP_SECRET/);
  });

  it('refuses fixed OTP and log staff OTP in production', () => {
    expect(() => loadEnv({ ...base, NODE_ENV: 'production', OTP_MODE: 'fixed' })).toThrow(
      /OTP_MODE/,
    );
    expect(() => loadEnv({ ...base, NODE_ENV: 'production', OTP_MODE: 'random' })).toThrow(
      /STAFF_OTP_DRIVER/,
    );
  });

  it('validates the file encryption key length', () => {
    expect(() =>
      loadEnv({ ...base, FILE_ENCRYPTION_KEY: Buffer.alloc(16).toString('base64') }),
    ).toThrow(/FILE_ENCRYPTION_KEY/);
  });

  it('requires Meta credentials when the meta WhatsApp driver is used', () => {
    expect(() => loadEnv({ ...base, WHATSAPP_DRIVER: 'meta' })).toThrow(/WHATSAPP_ACCESS_TOKEN/);
  });

  it('defaults to secure cookies in production', () => {
    const env = loadEnv({
      ...base,
      NODE_ENV: 'production',
      OTP_MODE: 'random',
      STAFF_OTP_DRIVER: 'whatsapp',
    });
    expect(env.COOKIE_SECURE).toBe(true);
  });
});
