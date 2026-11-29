import { formatEgp } from '@alraei/shared';

export const money = (piasters: number): string => formatEgp(piasters);

/** "صيام 8 ساعات" أو "مش محتاج صيام" */
export function fastingLabel(hours: number): string {
  if (hours <= 0) return 'مش محتاج صيام';
  if (hours === 1) return 'صيام ساعة';
  if (hours === 2) return 'صيام ساعتين';
  if (hours <= 10) return `صيام ${hours} ساعات`;
  return `صيام ${hours} ساعة`;
}

/** "النتيجة في 6 ساعات" أو "النتيجة في يومين" */
export function turnaroundLabel(hours: number): string {
  if (hours < 24) return `النتيجة في ${hours <= 10 ? `${hours} ساعات` : `${hours} ساعة`}`;
  const days = Math.round(hours / 24);
  if (days === 1) return 'النتيجة في يوم';
  if (days === 2) return 'النتيجة في يومين';
  return `النتيجة في ${days} أيام`;
}

export const WEEKDAYS_AR = ['الأحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت'];

export function timeLabel(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number) as [number, number];
  const suffix = h < 12 ? 'ص' : 'م';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${suffix}`;
}

export function dateLabel(iso: string | Date, opts: Intl.DateTimeFormatOptions = {}): string {
  return new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
    timeZone: 'Africa/Cairo',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    ...opts,
  }).format(new Date(iso));
}

export function dateTimeLabel(iso: string | Date): string {
  return new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
    timeZone: 'Africa/Cairo',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(iso));
}

export const siteUrl = (): string =>
  (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000').replace(/\/$/, '');
