'use client';

import { cn, Spinner } from '@alraei/ui';
import { toZoned } from '@alraei/shared';
import { useTranslations } from 'next-intl';
import { timeLabel, WEEKDAYS_AR } from '@/lib/format';
import type { DayAvailability } from './types';

interface Props {
  days: DayAvailability[] | null;
  loading: boolean;
  date: string | null;
  slotStart: string | null;
  onDate: (date: string) => void;
  onSlot: (startsAt: string) => void;
}

export function SlotPicker({ days, loading, date, slotStart, onDate, onSlot }: Props) {
  const t = useTranslations('booking');
  if (loading) {
    return (
      <p className="flex items-center gap-2 text-sm text-muted">
        <Spinner className="text-brand" /> {t('loadingSlots')}
      </p>
    );
  }
  if (!days) return <p className="text-sm text-muted">{t('chooseLocationFirst')}</p>;

  const today = toZoned(new Date()).date;
  const current = days.find((d) => d.date === date);
  const dayName = (d: DayAvailability, i: number) =>
    d.date === today
      ? t('today')
      : i === 1 && days[0]?.date === today
        ? t('tomorrow')
        : WEEKDAYS_AR[d.weekday];

  return (
    <div className="space-y-4">
      <div
        role="radiogroup"
        aria-label="اليوم"
        className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]"
      >
        {days.map((d, i) => {
          const disabled = d.closed || d.slots.length === 0;
          const on = d.date === date;
          return (
            <button
              key={d.date}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={disabled}
              onClick={() => onDate(d.date)}
              className={cn(
                'flex min-h-16 w-16 shrink-0 flex-col items-center justify-center rounded-xl border text-sm transition-colors',
                on
                  ? 'border-brand bg-brand text-white'
                  : 'border-line text-navy hover:border-navy/40',
                disabled && 'cursor-not-allowed border-dashed text-muted/60 hover:border-line',
              )}
            >
              <span className="text-xs">{dayName(d, i)}</span>
              <span className="text-lg font-bold">{Number(d.date.slice(8, 10))}</span>
              {d.closed ? <span className="text-[10px]">{t('closed')}</span> : null}
            </button>
          );
        })}
      </div>
      {current ? (
        current.slots.length > 0 ? (
          <div
            role="radiogroup"
            aria-label="الساعة"
            className="grid grid-cols-3 gap-2 sm:grid-cols-4"
          >
            {current.slots.map((s) => {
              const on = s.startsAt === slotStart;
              return (
                <button
                  key={s.startsAt}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => onSlot(s.startsAt)}
                  className={cn(
                    'min-h-touch rounded-xl border text-sm font-medium transition-colors',
                    on
                      ? 'border-brand bg-brand text-white'
                      : 'border-line text-navy hover:border-brand',
                  )}
                >
                  {timeLabel(s.time)}
                </button>
              );
            })}
          </div>
        ) : (
          <p className="text-sm text-muted">{t('noSlots')}</p>
        )
      ) : null}
    </div>
  );
}
