import { describe, expect, it } from 'vitest';
import { fastingLabel, timeLabel, turnaroundLabel } from './format';

describe('format', () => {
  it('writes fasting in natural Egyptian Arabic', () => {
    expect(fastingLabel(0)).toBe('مش محتاج صيام');
    expect(fastingLabel(8)).toBe('صيام 8 ساعات');
    expect(fastingLabel(12)).toBe('صيام 12 ساعة');
  });
  it('formats result time', () => {
    expect(turnaroundLabel(6)).toBe('النتيجة في 6 ساعات');
    expect(turnaroundLabel(48)).toBe('النتيجة في يومين');
  });
  it('formats 12-hour times', () => {
    expect(timeLabel('09:00')).toBe('9 ص');
    expect(timeLabel('21:00')).toBe('9 م');
    expect(timeLabel('12:30')).toBe('12:30 م');
  });
});
