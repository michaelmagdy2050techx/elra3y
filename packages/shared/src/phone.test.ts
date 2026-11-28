import { describe, expect, it } from 'vitest';
import { egyptianMobileSchema } from './phone.js';

describe('egyptianMobileSchema', () => {
  it.each(['01012345678', '+201012345678', '201012345678', '0101 234 5678'])(
    'normalizes %s to E.164',
    (input) => {
      expect(egyptianMobileSchema.parse(input)).toBe('+201012345678');
    },
  );

  it.each(['0123', '01312345678', '02012345678', 'abc'])('rejects %s', (input) => {
    expect(egyptianMobileSchema.safeParse(input).success).toBe(false);
  });
});
