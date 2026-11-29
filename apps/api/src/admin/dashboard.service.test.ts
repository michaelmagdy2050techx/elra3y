import { describe, expect, it } from 'vitest';
import { intervalText } from './dashboard.service.js';

describe('intervalText', () => {
  it('writes natural Egyptian Arabic intervals', () => {
    expect(intervalText(30)).toBe('شهر');
    expect(intervalText(60)).toBe('شهرين');
    expect(intervalText(90)).toBe('3 شهور');
    expect(intervalText(365)).toBe('365 يوم');
  });
});
