import { describe, expect, it } from 'vitest';
import { firstName, preparationText } from './booking-notifications.service.js';

describe('preparationText', () => {
  it('uses the longest fasting and lists special instructions once', () => {
    const text = preparationText([
      { fastingHours: 8, preparation: 'صيام من 8 لـ 12 ساعة.' },
      { fastingHours: 12, preparation: 'صيام 12 ساعة.' },
      { fastingHours: 0, preparation: 'أول عينة بول الصبح.' },
      { fastingHours: 0, preparation: 'أول عينة بول الصبح.' },
      { fastingHours: 0, preparation: 'مش محتاج صيام ولا تحضير.' },
    ]);
    expect(text).toBe('صيام 12 ساعة قبل الميعاد (مية بس مسموحة). أول عينة بول الصبح.');
  });

  it('says no fasting when none is needed', () => {
    expect(preparationText([{ fastingHours: 0, preparation: null }])).toBe('مش محتاج صيام.');
  });
});

describe('firstName', () => {
  it('takes the first word', () => expect(firstName(' سارة  علي ')).toBe('سارة'));
});
