'use client';

import { Alert, Card, Spinner } from '@alraei/ui';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api-client';
import { dateTimeLabel, money } from '@/lib/format';

interface PatientBooking {
  id: string;
  code: string;
  scheduledAt: string;
  place: string;
  total: number;
  items: { nameSnapshot: string }[];
}

export function BookingDone({ id }: { id: string }) {
  const t = useTranslations('done');
  const [booking, setBooking] = useState<PatientBooking | null | undefined>(undefined);

  useEffect(() => {
    api<PatientBooking[]>('/patient/bookings')
      .then((list) => setBooking(list.find((b) => b.id === id) ?? null))
      .catch(() => setBooking(null));
  }, [id]);

  return (
    <div className="mx-auto max-w-xl px-4 py-12">
      <div className="flex size-14 items-center justify-center rounded-full bg-whatsapp/10 text-whatsapp">
        <svg viewBox="0 0 24 24" className="size-8" aria-hidden="true">
          <path
            d="m5 12 5 5L19 7"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
      <h1 className="mt-5 text-3xl font-bold text-navy">{t('title')}</h1>
      <p className="mt-3 leading-relaxed text-muted">{t('text')}</p>

      {booking === undefined ? (
        <Spinner className="mt-8 text-brand" />
      ) : booking ? (
        <Card className="mt-8 space-y-4">
          <div>
            <p className="text-sm text-muted">{t('code')}</p>
            <p dir="ltr" className="text-end text-2xl font-bold tracking-wide text-navy">
              {booking.code}
            </p>
            <p className="mt-1 text-xs text-muted">{t('codeHint')}</p>
          </div>
          <dl className="space-y-3 border-t border-line pt-4 text-sm">
            <div>
              <dt className="text-muted">{t('when')}</dt>
              <dd className="font-medium text-navy">{dateTimeLabel(booking.scheduledAt)}</dd>
            </div>
            <div>
              <dt className="text-muted">{t('where')}</dt>
              <dd className="font-medium text-navy">{booking.place}</dd>
            </div>
            <div>
              <dt className="text-muted">{t('total')}</dt>
              <dd className="font-medium text-navy">{money(booking.total)}</dd>
            </div>
          </dl>
          <p className="text-sm text-navy">{booking.items.map((i) => i.nameSnapshot).join('، ')}</p>
        </Card>
      ) : (
        <Alert tone="success" className="mt-8">
          {t('text')}
        </Alert>
      )}

      <div className="mt-8 flex flex-wrap gap-3">
        <Link
          href="/account"
          className="inline-flex min-h-12 items-center rounded-xl bg-navy px-6 font-medium text-white"
        >
          {t('myFile')}
        </Link>
        <Link
          href="/"
          className="inline-flex min-h-12 items-center rounded-xl border border-line px-6 font-medium text-navy"
        >
          {t('home')}
        </Link>
      </div>
    </div>
  );
}
