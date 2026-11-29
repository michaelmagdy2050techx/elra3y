'use client';

import { Alert, Button, Card, OtpInput, Spinner } from '@alraei/ui';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { api, errorMessage } from '@/lib/api-client';

/** اللينك الآمن اللي بيوصل على الواتساب: OTP لرقم صاحب النتيجة وبعدها النتيجة */
export function ResultLink({ token }: { token: string }) {
  const t = useTranslations('result');
  const router = useRouter();
  const [masked, setMasked] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    api<{ maskedPhone: string }>(`/public/results/link/${encodeURIComponent(token)}/otp`, {
      method: 'POST',
    })
      .then((r) => setMasked(r.maskedPhone))
      .catch((err) => setError(errorMessage(err)));
  }, [token]);

  async function open() {
    setBusy(true);
    setError(null);
    try {
      const { reportId } = await api<{ reportId: string }>(
        `/public/results/link/${encodeURIComponent(token)}/verify`,
        {
          method: 'POST',
          body: { code },
        },
      );
      router.replace(`/account/results/${reportId}`);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <h1 className="text-3xl font-bold text-navy">{t('linkTitle')}</h1>
      <Card className="mt-6 space-y-4">
        {masked ? (
          <>
            <p className="leading-relaxed text-navy">
              {t.rich('linkText', { phone: () => <span dir="ltr">{masked}</span> })}
            </p>
            <OtpInput value={code} onChange={setCode} autoFocus />
            <Button
              className="w-full"
              size="lg"
              disabled={code.length !== 6 || busy}
              onClick={open}
            >
              {t('linkOpen')}
            </Button>
          </>
        ) : !error ? (
          <p className="flex items-center gap-2 text-muted">
            <Spinner className="text-brand" /> {t('linkChecking')}
          </p>
        ) : null}
        {error ? <Alert tone="error">{error}</Alert> : null}
      </Card>
    </div>
  );
}
