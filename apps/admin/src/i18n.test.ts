import { describe, expect, it } from 'vitest';
import i18n from './i18n';

describe('admin i18n', () => {
  it('interpolates single-brace variables', () => {
    expect(i18n.t('dashboard.unopened', { days: 2 })).toBe('نتايج ماتفتحتش من أكتر من 2 يوم');
    expect(i18n.t('bookings.count', { count: 3 })).toBe('3 حجز');
  });
});
