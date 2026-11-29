/**
 * تحويل الأوقات بين UTC وتوقيت مصر (Africa/Cairo).
 * مصر عندها توقيت صيفي (+3 في الصيف و +2 في الشتا)، فمينفعش نستخدم فرق ثابت.
 */
export const LAB_TIMEZONE = 'Africa/Cairo';

const formatters = new Map<string, Intl.DateTimeFormat>();
function partsFormatter(timeZone: string): Intl.DateTimeFormat {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      weekday: 'short',
    });
    formatters.set(timeZone, f);
  }
  return f;
}

const WEEKDAYS: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

export interface ZonedParts {
  /** YYYY-MM-DD */
  date: string;
  /** HH:mm */
  time: string;
  /** 0 = الأحد */
  weekday: number;
  year: number;
  hour: number;
  minute: number;
}

export function toZoned(at: Date, timeZone = LAB_TIMEZONE): ZonedParts {
  const parts = Object.fromEntries(
    partsFormatter(timeZone)
      .formatToParts(at)
      .map((p) => [p.type, p.value]),
  ) as Record<string, string>;
  return {
    date: `${parts['year']}-${parts['month']}-${parts['day']}`,
    time: `${parts['hour']}:${parts['minute']}`,
    weekday: WEEKDAYS[parts['weekday'] ?? 'Sun'] ?? 0,
    year: Number(parts['year']),
    hour: Number(parts['hour']),
    minute: Number(parts['minute']),
  };
}

function offsetMinutes(at: Date, timeZone: string): number {
  const p = toZoned(at, timeZone);
  const [y, m, d] = p.date.split('-').map(Number) as [number, number, number];
  const asUtc = Date.UTC(y, m - 1, d, p.hour, p.minute, at.getUTCSeconds());
  return Math.round((asUtc - at.getTime()) / 60_000);
}

/** "2026-07-01" + "09:00" بتوقيت القاهرة → الوقت بـ UTC */
export function fromZoned(date: string, time: string, timeZone = LAB_TIMEZONE): Date {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const [hh, mm] = time.split(':').map(Number) as [number, number];
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  const first = offsetMinutes(new Date(guess), timeZone);
  let utc = guess - first * 60_000;
  const second = offsetMinutes(new Date(utc), timeZone);
  if (second !== first) utc = guess - second * 60_000;
  return new Date(utc);
}

/** بيزود أيام على تاريخ YYYY-MM-DD */
export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** "الأحد 30 نوفمبر، 9:00 ص" للرسايل والواجهة */
export function formatArabicDateTime(at: Date, timeZone = LAB_TIMEZONE): string {
  return new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
    timeZone,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    hour: 'numeric',
    minute: '2-digit',
  }).format(at);
}
