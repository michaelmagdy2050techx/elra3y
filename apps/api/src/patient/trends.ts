export interface TrendPoint {
  at: string;
  value: number;
  refLow: number | null;
  refHigh: number | null;
  flag: string | null;
  reportId: string;
}

export interface TrendSeries {
  testId: string;
  code: string;
  nameAr: string;
  unit: string;
  points: TrendPoint[];
  /** آخر معدل طبيعي (للمنطقة المظللة في الرسم) */
  refLow: number | null;
  refHigh: number | null;
}

interface ValueRow {
  testId: string;
  unit: string | null;
  valueNumeric: number | null;
  refLow: number | null;
  refHigh: number | null;
  flag: string | null;
  measuredAt: Date;
  reportId: string;
  test: { code: string; nameAr: string };
}

/**
 * "تابع أرقامك مع الوقت": سلسلة لكل تحليل رقمي. لو نفس التحليل اتعمل بوحدات مختلفة
 * كل وحدة بتبقى سلسلة لوحدها، عشان الأرقام متتخلطش في نفس الرسم.
 */
export function buildTrends(rows: ValueRow[]): TrendSeries[] {
  const series = new Map<string, TrendSeries>();
  for (const r of [...rows].sort((a, b) => a.measuredAt.getTime() - b.measuredAt.getTime())) {
    if (r.valueNumeric === null || !r.unit) continue;
    const key = `${r.testId}|${r.unit}`;
    let s = series.get(key);
    if (!s) {
      s = {
        testId: r.testId,
        code: r.test.code,
        nameAr: r.test.nameAr,
        unit: r.unit,
        points: [],
        refLow: null,
        refHigh: null,
      };
      series.set(key, s);
    }
    s.points.push({
      at: r.measuredAt.toISOString(),
      value: r.valueNumeric,
      refLow: r.refLow,
      refHigh: r.refHigh,
      flag: r.flag,
      reportId: r.reportId,
    });
    s.refLow = r.refLow;
    s.refHigh = r.refHigh;
  }
  // التحاليل اللي ليها قراءات أكتر الأول (الأهم للمتابعة)
  return [...series.values()].sort(
    (a, b) => b.points.length - a.points.length || a.nameAr.localeCompare(b.nameAr, 'ar'),
  );
}
