import { describe, expect, it } from 'vitest';
import { buildTrends } from './trends.js';

const row = (testId: string, unit: string | null, value: number | null, day: number) => ({
  testId,
  unit,
  valueNumeric: value,
  refLow: 70,
  refHigh: 99,
  flag: 'NORMAL',
  measuredAt: new Date(Date.UTC(2026, 0, day)),
  reportId: `r${day}`,
  test: { code: testId.toUpperCase(), nameAr: testId === 'fbs' ? 'سكر صائم' : 'فيتامين د' },
});

describe('buildTrends', () => {
  it('builds chronological series and never mixes units', () => {
    const trends = buildTrends([
      row('fbs', 'mg/dL', 120, 3),
      row('fbs', 'mg/dL', 148, 1),
      row('fbs', 'mmol/L', 7.4, 2),
      row('vitd', 'ng/mL', 20, 1),
      row('vitd', 'ng/mL', null, 2),
    ]);
    expect(trends.map((s) => [s.code, s.unit, s.points.map((p) => p.value)])).toEqual([
      ['FBS', 'mg/dL', [148, 120]],
      ['FBS', 'mmol/L', [7.4]],
      ['VITD', 'ng/mL', [20]],
    ]);
    expect(trends[0]).toMatchObject({ refLow: 70, refHigh: 99 });
  });
});
