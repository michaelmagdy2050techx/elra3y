'use client';

import { egyptianMobileSchema } from '@alraei/shared';
import { Alert, Button, Card, Checkbox, OtpInput, TextField } from '@alraei/ui';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { api, errorMessage } from '@/lib/api-client';

export function LoginForm({ next }: { next: string }) {
  const t = useTranslations('auth');
  const router = useRouter();
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [privacy, setPrivacy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!sent && !egyptianMobileSchema.safeParse(phone).success) {
      setError('اكتب رقم واتساب صحيح');
      return;
    }
    if (sent && !privacy) {
      setError(t('privacyRequired'));
      return;
    }
    setBusy(true);
    try {
      if (!sent) {
        await api('/auth/patient/otp', { method: 'POST', body: { phone } });
        setSent(true);
      } else {
        await api('/auth/patient/verify', {
          method: 'POST',
          body: { phone, code, acceptPrivacyPolicy: true },
        });
        router.replace(next);
        router.refresh();
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <h1 className="text-3xl font-bold text-navy">{t('title')}</h1>
      <p className="mt-3 leading-relaxed text-muted">{t('text')}</p>
      <Card className="mt-8">
        <form onSubmit={submit} className="space-y-4">
          <TextField
            label={t('phone')}
            type="tel"
            inputMode="tel"
            dir="ltr"
            autoComplete="tel"
            placeholder="01xxxxxxxxx"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            disabled={sent}
            className="[&_input]:text-start"
          />
          {sent ? (
            <>
              <Alert tone="info">{t('sentTo', { phone })}</Alert>
              <OtpInput value={code} onChange={setCode} autoFocus />
              <Checkbox
                checked={privacy}
                onChange={(e) => setPrivacy(e.target.checked)}
                label={t.rich('privacy', {
                  link: (chunks) => (
                    <Link
                      href="/privacy"
                      target="_blank"
                      className="text-brand underline underline-offset-2"
                    >
                      {chunks}
                    </Link>
                  ),
                })}
              />
            </>
          ) : null}
          {error ? <Alert tone="error">{error}</Alert> : null}
          <Button
            type="submit"
            className="w-full"
            size="lg"
            disabled={busy || (sent && code.length !== 6)}
          >
            {sent ? t('verify') : t('send')}
          </Button>
          {sent ? (
            <button
              type="button"
              onClick={() => {
                setSent(false);
                setCode('');
              }}
              className="min-h-touch text-sm font-medium text-brand"
            >
              {t('changePhone')}
            </button>
          ) : null}
        </form>
      </Card>
    </div>
  );
}
