import { describe, expect, it } from 'vitest';
import { hourlyStarts } from './availability.service.js';

describe('hourlyStarts', () => {
  it('lists every full hour inside opening hours', () => {
    expect(hourlyStarts('08:00', '12:00')).toEqual(['08:00', '09:00', '10:00', '11:00']);
    expect(hourlyStarts('14:30', '16:00')).toEqual(['14:30']);
    expect(hourlyStarts('10:00', '10:30')).toEqual([]);
  });
});
