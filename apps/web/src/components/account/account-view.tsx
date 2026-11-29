'use client';

import { BOOKING_STATUS_LABELS } from '@alraei/shared';
import {
  Alert,
  BOOKING_STATUS_TONES,
  Badge,
  Button,
  Card,
  Checkbox,
  EmptyState,
  SelectField,
  Spinner,
  TextField,
  cn,
} from '@alraei/ui';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { SlotPicker } from '@/components/booking/slot-picker';
import type { DayAvailability } from '@/components/booking/types';
import { api, errorMessage } from '@/lib/api-client';
import { downloadFile } from '@/lib/download';
import { dateTimeLabel, money } from '@/lib/format';
import { TrendsChart, type TrendSeries } from './trends-chart';
import { usePatient } from './use-patient';

interface PatientBooking {
  id: string;
  code: string;
  status: keyof typeof BOOKING_STATUS_LABELS;
  scheduledAt: string;
  locationType: 'BRANCH' | 'HOME';
  branchId: string;
  zoneId: string | null;
  place: string;
  profile: { id: string; fullName: string };
  items: { nameSnapshot: string }[];
  total: number;
  result: { id: string } | null;
  canChange: boolean;
}

interface ResultSummary {
  id: string;
  profile: { id: string };
  pdfFile: { id: string } | null;
}

const RELATIONS = ['SPOUSE', 'CHILD', 'PARENT', 'SIBLING', 'OTHER'] as const;

export function AccountView() {
  const t = useTranslations('account');
  const tr = useTranslations('relations');
  const router = useRouter();
  const { me, reload } = usePatient();
  const [profileId, setProfileId] = useState('');
  const [bookings, setBookings] = useState<PatientBooking[] | null>(null);
  const [results, setResults] = useState<ResultSummary[]>([]);
  const [trends, setTrends] = useState<{ series: TrendSeries[]; disclaimer: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (me && !profileId)
      setProfileId(me.profiles.find((p) => p.relation === 'SELF')?.id ?? me.profiles[0]?.id ?? '');
  }, [me, profileId]);

  const loadBookings = useCallback(async () => {
    const [b, r] = await Promise.all([
      api<PatientBooking[]>('/patient/bookings'),
      api<ResultSummary[]>('/patient/results'),
    ]);
    setBookings(b);
    setResults(r);
  }, []);
  useEffect(() => {
    if (me) void loadBookings().catch(() => undefined);
  }, [me, loadBookings]);

  useEffect(() => {
    if (!profileId) return;
    setTrends(null);
    api<{ series: TrendSeries[]; disclaimer: string }>(`/patient/profiles/${profileId}/trends`)
      .then(setTrends)
      .catch(() => setTrends({ series: [], disclaimer: '' }));
  }, [profileId]);

  if (!me) {
    return (
      <div className="flex justify-center py-24">
        <Spinner className="size-8 text-brand" />
      </div>
    );
  }

  const mine = (bookings ?? []).filter((b) => b.profile.id === profileId);
  const latest = mine.find((b) => b.status !== 'CANCELLED');

  async function logout() {
    await api('/auth/patient/logout', { method: 'POST' }).catch(() => undefined);
    router.replace('/');
    router.refresh();
  }

  return (
    <div className="mx-auto max-w-4xl space-y-10 px-4 py-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold text-navy">{t('title')}</h1>
          <p dir="rtl" className="mt-1 text-sm text-muted">
            {t('patientCode', { code: me.patientCode })}
          </p>
        </div>
        <Button variant="ghost" onClick={logout}>
          {t('logout')}
        </Button>
      </header>

      {notice ? (
        <Alert tone="success" onClick={() => setNotice(null)}>
          {notice}
        </Alert>
      ) : null}

      {/* -------------------------------------------------- العيلة */}
      <section aria-labelledby="family-title" className="space-y-3">
        <h2 id="family-title" className="sr-only">
          {t('family')}
        </h2>
        <div role="radiogroup" aria-label={t('showFor')} className="flex flex-wrap gap-2">
          {me.profiles.map((p) => (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={p.id === profileId}
              onClick={() => setProfileId(p.id)}
              className={cn(
                'min-h-touch rounded-xl border px-4 text-start text-sm transition-colors',
                p.id === profileId
                  ? 'border-navy bg-navy text-white'
                  : 'border-line text-navy hover:border-navy/40',
              )}
            >
              <span className="block font-medium">{p.fullName}</span>
              <span
                className={cn('block text-xs', p.id === profileId ? 'text-white/75' : 'text-muted')}
              >
                {tr(p.relation)}
              </span>
            </button>
          ))}
          <AddFamily
            onAdded={async (id) => {
              await reload();
              setProfileId(id);
            }}
          />
        </div>
      </section>

      {/* -------------------------------------------------- آخر نتيجة */}
      <Section title={t('latest')} id="latest">
        {bookings === null ? (
          <Spinner className="text-brand" />
        ) : !latest ? (
          <EmptyState
            title={t('noBookings')}
            action={
              <Link
                href="/book"
                className="inline-flex min-h-touch items-center rounded-xl bg-brand px-5 font-medium text-white"
              >
                {t('bookFirst')}
              </Link>
            }
          />
        ) : (
          <LatestCard
            booking={latest}
            pdf={!!results.find((r) => r.id === latest.result?.id)?.pdfFile}
            onSent={() => setNotice(t('sentWhatsapp'))}
          />
        )}
      </Section>

      {/* -------------------------------------------------- الرسم البياني */}
      <Section title={t('trends')} id="trends">
        {trends === null ? (
          <Spinner className="text-brand" />
        ) : (
          <Card>
            <TrendsChart
              key={profileId}
              series={trends.series}
              disclaimer={trends.disclaimer || t('disclaimer')}
            />
          </Card>
        )}
      </Section>

      {/* -------------------------------------------------- السجل */}
      <Section title={t('history')} id="history">
        {mine.length === 0 ? (
          <p className="text-sm text-muted">{t('noBookings')}</p>
        ) : (
          <ul className="divide-y divide-line rounded-card border border-line">
            {mine.map((b) => (
              <BookingRow
                key={b.id}
                booking={b}
                onChanged={async (msg) => {
                  setNotice(msg);
                  await loadBookings();
                }}
              />
            ))}
          </ul>
        )}
      </Section>

      {/* -------------------------------------------------- هات صاحبك */}
      <Section title={t('referral')} id="referral">
        <Referral code={me.referralCode} />
      </Section>

      {/* -------------------------------------------------- الإعدادات */}
      <Section title={t('settings')} id="settings">
        <PrivacySettings patientCode={me.patientCode} onNotice={setNotice} />
      </Section>
    </div>
  );
}

function Section({ title, id, children }: { title: string; id: string; children: ReactNode }) {
  return (
    <section aria-labelledby={`${id}-title`} className="space-y-4">
      <h2 id={`${id}-title`} className="text-xl font-bold text-navy">
        {title}
      </h2>
      {children}
    </section>
  );
}

function LatestCard({
  booking,
  pdf,
  onSent,
}: {
  booking: PatientBooking;
  pdf: boolean;
  onSent: () => void;
}) {
  const t = useTranslations('account');
  const [busy, setBusy] = useState(false);
  const ready = !!booking.result;
  const inLab = ['SAMPLE_COLLECTED', 'IN_LAB'].includes(booking.status);
  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-medium text-navy">
            {booking.items.map((i) => i.nameSnapshot).join('، ')}
          </p>
          <p className="mt-1 text-sm text-muted">{dateTimeLabel(booking.scheduledAt)}</p>
        </div>
        <Badge tone={ready ? 'success' : inLab ? 'navy' : 'brand'} className="text-sm">
          {ready
            ? t('statusReady')
            : inLab
              ? t('statusInLab')
              : BOOKING_STATUS_LABELS[booking.status]}
        </Badge>
      </div>
      {ready ? (
        <div className="flex flex-wrap gap-2">
          <Link
            href={`/account/results/${booking.result!.id}`}
            className="inline-flex min-h-touch items-center rounded-xl bg-navy px-5 text-sm font-medium text-white"
          >
            {t('viewResult')}
          </Link>
          {pdf ? (
            <Button
              variant="outline"
              onClick={() =>
                downloadFile(`/patient/results/${booking.result!.id}/pdf`, `${booking.code}.pdf`)
              }
            >
              {t('downloadPdf')}
            </Button>
          ) : null}
          <Button
            variant="whatsapp"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await api(`/patient/results/${booking.result!.id}/send-whatsapp`, {
                  method: 'POST',
                });
                onSent();
              } finally {
                setBusy(false);
              }
            }}
          >
            {t('sendWhatsapp')}
          </Button>
        </div>
      ) : null}
    </Card>
  );
}

function BookingRow({
  booking,
  onChanged,
}: {
  booking: PatientBooking;
  onChanged: (msg: string) => Promise<void>;
}) {
  const t = useTranslations('account');
  const [mode, setMode] = useState<'idle' | 'cancel' | 'reschedule'>('idle');
  const [days, setDays] = useState<DayAvailability[] | null>(null);
  const [date, setDate] = useState<string | null>(null);
  const [slot, setSlot] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function openReschedule() {
    setMode('reschedule');
    const id = booking.locationType === 'HOME' ? booking.zoneId : booking.branchId;
    const data = await api<DayAvailability[]>(
      `/public/booking/availability?locationType=${booking.locationType}&locationId=${id}&days=14`,
    );
    setDays(data);
    setDate(data.find((d) => d.slots.length)?.date ?? null);
  }

  async function run(fn: () => Promise<unknown>, msg: string) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      setMode('idle');
      await onChanged(msg);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="space-y-3 px-4 py-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-medium text-navy">
            {booking.items.map((i) => i.nameSnapshot).join('، ')}
          </p>
          <p className="mt-1 text-sm text-muted">
            {dateTimeLabel(booking.scheduledAt)}، {booking.place}
          </p>
          <p className="mt-1 text-sm text-muted">
            <span dir="ltr">{booking.code}</span>، {money(booking.total)}
          </p>
        </div>
        <Badge tone={BOOKING_STATUS_TONES[booking.status]}>
          {BOOKING_STATUS_LABELS[booking.status]}
        </Badge>
      </div>
      <div className="flex flex-wrap gap-2">
        {booking.result ? (
          <Link
            href={`/account/results/${booking.result.id}`}
            className="inline-flex min-h-touch items-center rounded-xl border border-line px-4 text-sm font-medium text-navy"
          >
            {t('viewResult')}
          </Link>
        ) : null}
        {booking.canChange && mode === 'idle' ? (
          <>
            <Button variant="outline" onClick={openReschedule}>
              {t('reschedule')}
            </Button>
            <Button variant="ghost" className="text-blood" onClick={() => setMode('cancel')}>
              {t('cancel')}
            </Button>
          </>
        ) : null}
      </div>
      {mode === 'cancel' ? (
        <div className="space-y-3 rounded-xl bg-surface p-4">
          <p className="text-sm text-navy">{t('cancelConfirm')}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              className="bg-blood hover:bg-blood/90"
              disabled={busy}
              onClick={() =>
                run(
                  () => api(`/patient/bookings/${booking.id}/cancel`, { method: 'POST', body: {} }),
                  t('cancelled'),
                )
              }
            >
              {t('cancelYes')}
            </Button>
            <Button variant="ghost" onClick={() => setMode('idle')}>
              إرجع
            </Button>
          </div>
        </div>
      ) : null}
      {mode === 'reschedule' ? (
        <div className="space-y-4 rounded-xl bg-surface p-4">
          <SlotPicker
            days={days}
            loading={days === null}
            date={date}
            slotStart={slot}
            onDate={(d) => {
              setDate(d);
              setSlot(null);
            }}
            onSlot={setSlot}
          />
          <div className="flex flex-wrap gap-2">
            <Button
              variant="booking"
              disabled={!slot || busy}
              onClick={() =>
                run(
                  () =>
                    api(`/patient/bookings/${booking.id}/reschedule`, {
                      method: 'POST',
                      body: { slotStart: slot },
                    }),
                  t('rescheduled'),
                )
              }
            >
              {t('rescheduleSave')}
            </Button>
            <Button variant="ghost" onClick={() => setMode('idle')}>
              إرجع
            </Button>
          </div>
        </div>
      ) : null}
      {error ? <Alert tone="error">{error}</Alert> : null}
    </li>
  );
}

function AddFamily({ onAdded }: { onAdded: (id: string) => Promise<void> }) {
  const t = useTranslations('account');
  const tb = useTranslations('booking');
  const tr = useTranslations('relations');
  const [open, setOpen] = useState(false);
  const [fullName, setFullName] = useState('');
  const [relation, setRelation] = useState('');
  const [sex, setSex] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const created = await api<{ id: string }>('/patient/profiles', {
        method: 'POST',
        body: { fullName, relation, sex: sex || null, birthDate: birthDate || null },
      });
      setOpen(false);
      setFullName('');
      setRelation('');
      await onAdded(created.id);
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="min-h-touch rounded-xl border border-dashed border-line px-4 text-sm font-medium text-brand hover:border-brand"
      >
        + {t('addFamily')}
      </button>
    );
  }
  return (
    <form onSubmit={submit} className="w-full space-y-4 rounded-card border border-line p-4">
      <h3 className="font-bold text-navy">{t('addFamilyTitle')}</h3>
      <TextField
        label={tb('fullName')}
        value={fullName}
        onChange={(e) => setFullName(e.target.value)}
        required
        minLength={3}
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <SelectField
          label={tb('relation')}
          value={relation}
          onChange={(e) => setRelation(e.target.value)}
          required
        >
          <option value="">—</option>
          {RELATIONS.map((r) => (
            <option key={r} value={r}>
              {tr(r)}
            </option>
          ))}
        </SelectField>
        <SelectField label={tb('sex')} value={sex} onChange={(e) => setSex(e.target.value)}>
          <option value="">—</option>
          <option value="MALE">{tb('male')}</option>
          <option value="FEMALE">{tb('female')}</option>
        </SelectField>
        <TextField
          label={tb('birthDate')}
          type="date"
          value={birthDate}
          onChange={(e) => setBirthDate(e.target.value)}
        />
      </div>
      {error ? <Alert tone="error">{error}</Alert> : null}
      <div className="flex gap-2">
        <Button type="submit">{t('add')}</Button>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
          إرجع
        </Button>
      </div>
    </form>
  );
}

function Referral({ code }: { code: string }) {
  const t = useTranslations('account');
  const [copied, setCopied] = useState(false);
  return (
    <Card className="flex flex-wrap items-center justify-between gap-4">
      <div>
        <p className="text-sm text-muted">{t('referralText')}</p>
        <p dir="ltr" className="mt-1 text-end text-2xl font-bold tracking-widest text-navy">
          {code}
        </p>
      </div>
      <Button
        variant="outline"
        onClick={async () => {
          await navigator.clipboard?.writeText(code).catch(() => undefined);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        }}
      >
        <span aria-live="polite">{copied ? t('copied') : t('copy')}</span>
      </Button>
    </Card>
  );
}

function PrivacySettings({
  patientCode,
  onNotice,
}: {
  patientCode: string;
  onNotice: (msg: string) => void;
}) {
  const t = useTranslations('account');
  const [marketing, setMarketing] = useState<boolean | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    api<Record<string, { granted: boolean }>>('/patient/consents')
      .then((c) => setMarketing(c['MARKETING_WHATSAPP']?.granted ?? false))
      .catch(() => undefined);
  }, []);

  return (
    <Card className="space-y-5">
      <div>
        <Checkbox
          checked={!!marketing}
          disabled={marketing === null}
          onChange={async (e) => {
            const granted = e.target.checked;
            setMarketing(granted);
            await api('/patient/consents', {
              method: 'PUT',
              body: { type: 'MARKETING_WHATSAPP', granted },
            }).catch(() => setMarketing(!granted));
          }}
          label={t('marketing')}
        />
        <p className="ps-8 text-sm text-muted">{t('marketingHint')}</p>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
        <p className="text-sm text-muted">{t('exportHint')}</p>
        <Button
          variant="outline"
          onClick={() => downloadFile('/patient/data-export', `alraei-data-${patientCode}.json`)}
        >
          {t('exportData')}
        </Button>
      </div>
      <div className="border-t border-line pt-5">
        {confirmDelete ? (
          <div className="space-y-3">
            <p className="text-sm text-navy">{t('deleteConfirm')}</p>
            <div className="flex gap-2">
              <Button
                className="bg-blood hover:bg-blood/90"
                onClick={async () => {
                  await api('/patient/deletion-request', { method: 'POST', body: {} });
                  setConfirmDelete(false);
                  onNotice(t('deleteRequested'));
                }}
              >
                {t('deleteYes')}
              </Button>
              <Button variant="ghost" onClick={() => setConfirmDelete(false)}>
                إرجع
              </Button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="min-h-touch text-sm text-blood"
          >
            {t('deleteAccount')}
          </button>
        )}
      </div>
    </Card>
  );
}
