export type SexValue = 'MALE' | 'FEMALE';
export type ResultFlagValue = 'LOW' | 'NORMAL' | 'HIGH' | 'ABNORMAL';

export interface ReferenceRangeLike {
  unit: string;
  sex: SexValue | null;
  ageMinDays: number | null;
  ageMaxDays: number | null;
  low: number | null;
  high: number | null;
  text?: string | null;
}

export interface PatientFacts {
  sex: SexValue | null;
  /** السن بالأيام وقت التحليل، أو null لو تاريخ الميلاد مش معروف */
  ageDays: number | null;
}

/**
 * بيختار أنسب معدل طبيعي للمريض بنفس الوحدة.
 * الأولوية للأدق: معدل محدد بالنوع والسن، بعدين بالنوع بس أو بالسن بس، وآخر حاجة المعدل العام.
 */
export function pickReferenceRange<T extends ReferenceRangeLike>(
  ranges: readonly T[],
  unit: string,
  patient: PatientFacts,
): T | null {
  let best: T | null = null;
  let bestScore = -1;
  for (const r of ranges) {
    if (r.unit !== unit) continue;
    if (r.sex !== null && r.sex !== patient.sex) continue;
    const hasAge = r.ageMinDays !== null || r.ageMaxDays !== null;
    if (hasAge) {
      if (patient.ageDays === null) continue;
      if (r.ageMinDays !== null && patient.ageDays < r.ageMinDays) continue;
      if (r.ageMaxDays !== null && patient.ageDays > r.ageMaxDays) continue;
    }
    const score = (r.sex !== null ? 2 : 0) + (hasAge ? 1 : 0);
    if (score > bestScore) {
      best = r;
      bestScore = score;
    }
  }
  return best;
}

/** بيحدد القيمة الرقمية أقل ولا أعلى ولا جوه المعدل الطبيعي. */
export function computeNumericFlag(
  value: number,
  low: number | null,
  high: number | null,
): ResultFlagValue | null {
  if (low === null && high === null) return null;
  if (low !== null && value < low) return 'LOW';
  if (high !== null && value > high) return 'HIGH';
  return 'NORMAL';
}

/** السن بالأيام في تاريخ معين */
export function ageInDays(birthDate: Date | null, at: Date): number | null {
  if (!birthDate) return null;
  return Math.floor((at.getTime() - birthDate.getTime()) / 86_400_000);
}
