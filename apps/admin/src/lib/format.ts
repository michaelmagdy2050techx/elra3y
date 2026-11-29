import { formatEgp } from '@alraei/shared';

export const money = (piasters: number | null | undefined): string =>
  piasters === null || piasters === undefined ? '—' : formatEgp(piasters);

const fmt = (opts: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('ar-EG-u-nu-latn', { timeZone: 'Africa/Cairo', ...opts });

export const dateTime = (iso: string | Date) =>
  fmt({
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(iso));
export const time = (iso: string | Date) =>
  fmt({ hour: 'numeric', minute: '2-digit' }).format(new Date(iso));
export const date = (iso: string | Date) =>
  fmt({ day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso));

/** جنيه ← قرش (للإدخال في الفورم) */
export const toPiasters = (egp: string): number => Math.round(Number(egp) * 100);
export const toEgp = (piasters: number): string => String(piasters / 100);
