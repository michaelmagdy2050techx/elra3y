'use client';

import { BOOKING_STATUS_TONES, Alert, Badge, Button, OtpInput, TextField } from '@alraei/ui';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { api, errorMessage } from '@/lib/api-client';
import { dateTimeLabel } from '@/lib/format';

interface TrackResult {
  code: string;
  status: string;
  statusLabel: string;
  scheduledAt: string;
  place: string;
  items: string[];
  timeline: { status: string; label: string; at: string }[];
  resultReady: boolean;
}

/** "تابع حالة تحليلك": الكود + OTP قبل ما تظهر أي تفاصيل */
export function TrackBooking() {
  const t = useTranslations('track');
  const [code, setCode] = useState('');
  const [otp, setOtp] = useState('');
  const [step, setStep] = useState<'code' | 'otp' | 'done'>('code');
  const [result, setResult] = useState<TrackResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (step === 'code') {
        await api('/public/track/otp', { method: 'POST', body: { code } });
        setStep('otp');
      } else {
        setResult(
          await api<TrackResult>('/public/track/verify', { method: 'POST', body: { code, otp } }),
        );
        setStep('done');
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    setStep('code');
    setCode('');
    setOtp('');
    setResult(null);
  }

  return (
    <section
      aria-labelledby="track-title"
      className="rounded-card-lg border border-line bg-white p-4 sm:p-6"
    >
      <h2 id="track-title" className="text-lg font-bold text-navy">
        {t('title')}
      </h2>
      {step !== 'done' ? (
        <form onSubmit={submit} className="mt-3 space-y-4">
          <p className="text-sm leading-relaxed text-muted">{t('text')}</p>
          <TextField
            label={t('codeLabel')}
            dir="ltr"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder={t('codePlaceholder')}
            disabled={step === 'otp'}
            required
            className="[&_input]:text-start"
          />
          {step === 'otp' ? (
            <>
              <Alert tone="info">{t('sentTo')}</Alert>
              <OtpInput value={otp} onChange={setOtp} autoFocus />
            </>
          ) : null}
          {error ? <Alert tone="error">{error}</Alert> : null}
          <Button
            type="submit"
            variant="primary"
            className="w-full"
            disabled={busy || (step === 'otp' && otp.length !== 6)}
          >
            {step === 'code' ? t('send') : t('verify')}
          </Button>
        </form>
      ) : result ? (
        <div className="mt-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span dir="ltr" className="font-medium">
              {result.code}
            </span>
            <Badge tone={BOOKING_STATUS_TONES[result.status]}>{result.statusLabel}</Badge>
          </div>
          <p className="text-sm text-muted">
            {dateTimeLabel(result.scheduledAt)}، {result.place}
          </p>
          <p className="text-sm text-navy">{result.items.join('، ')}</p>
          <ol className="space-y-2 border-s-2 border-line ps-4">
            {result.timeline.map((e) => (
              <li key={`${e.status}-${e.at}`} className="text-sm">
                <span className="font-medium text-navy">{e.label}</span>{' '}
                <span className="text-muted">{dateTimeLabel(e.at)}</span>
              </li>
            ))}
          </ol>
          {result.resultReady ? (
            <Link
              href="/account"
              className="flex min-h-touch items-center justify-center rounded-xl bg-whatsapp px-4 font-medium text-white"
            >
              {t('openResult')}
            </Link>
          ) : null}
          <Button variant="ghost" className="w-full" onClick={reset}>
            {t('again')}
          </Button>
        </div>
      ) : null}
    </section>
  );
}
