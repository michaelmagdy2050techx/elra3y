import { describe, expect, it } from 'vitest';
import { loadEnv } from './env.js';

describe('loadEnv', () => {
  it('applies development defaults', () => {
    const env = loadEnv({});
    expect(env.API_PORT).toBe(4000);
    expect(env.OTP_MODE).toBe('fixed');
  });

  it('refuses fixed OTP in production', () => {
    expect(() => loadEnv({ NODE_ENV: 'production', OTP_MODE: 'fixed' })).toThrow(/OTP_MODE/);
  });

  it('accepts random OTP in production', () => {
    expect(loadEnv({ NODE_ENV: 'production', OTP_MODE: 'random' }).OTP_MODE).toBe('random');
  });
});
