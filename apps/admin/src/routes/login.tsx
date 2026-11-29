import { Alert, Button, Card, Logo, OtpInput, TextField } from '@alraei/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { api, errorMessage } from '../lib/api';

export function LoginPage() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (!challengeId) {
        const res = await api<{ challengeId: string }>('/auth/staff/login', 'POST', {
          email,
          password,
        });
        setChallengeId(res.challengeId);
      } else {
        await api('/auth/staff/verify', 'POST', { challengeId, code });
        // تحميل كامل للصفحة عشان كل البيانات تبدأ من الجلسة الجديدة
        qc.clear();
        window.location.assign('/');
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-surface p-4">
      <Card className="w-full max-w-sm space-y-6 p-6">
        <Logo />
        <h1 className="text-xl font-bold text-navy">{t('login.title')}</h1>
        <form onSubmit={submit} className="space-y-4">
          {!challengeId ? (
            <>
              <TextField
                label={t('login.email')}
                type="email"
                dir="ltr"
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="[&_input]:text-start"
              />
              <TextField
                label={t('login.password')}
                type="password"
                dir="ltr"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="[&_input]:text-start"
              />
            </>
          ) : (
            <>
              <Alert tone="info">{t('login.codeSent')}</Alert>
              <OtpInput value={code} onChange={setCode} autoFocus />
            </>
          )}
          {error ? <Alert tone="error">{error}</Alert> : null}
          <Button
            type="submit"
            className="w-full"
            disabled={busy || (!!challengeId && code.length !== 6)}
          >
            {challengeId ? t('login.verify') : t('login.next')}
          </Button>
          {challengeId ? (
            <button
              type="button"
              className="min-h-touch text-sm text-brand"
              onClick={() => {
                setChallengeId(null);
                setCode('');
              }}
            >
              {t('login.back')}
            </button>
          ) : null}
        </form>
      </Card>
    </main>
  );
}
