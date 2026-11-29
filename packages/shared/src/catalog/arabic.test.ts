import { describe, expect, it } from 'vitest';
import { normalizeArabic, slugify } from './arabic.js';

describe('normalizeArabic', () => {
  it('unifies common spelling variants', () => {
    expect(normalizeArabic('صورة دم')).toBe(normalizeArabic('صوره  دم'));
    expect(normalizeArabic('إنزيم الكبد')).toBe(normalizeArabic('انزيم الكبد'));
    expect(normalizeArabic('فِيتَامِين')).toBe('فيتامين');
    expect(normalizeArabic('HbA1c')).toBe('hba1c');
  });
});

describe('slugify', () => {
  it('keeps Arabic letters and joins words with dashes', () => {
    expect(slugify(' السكر التراكمي (HbA1c) ')).toBe('السكر-التراكمي-hba1c');
    expect(slugify('باقة الجيم!!')).toBe('باقة-الجيم');
  });
});
