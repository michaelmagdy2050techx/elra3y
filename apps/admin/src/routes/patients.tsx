import { BOOKING_STATUS_LABELS, type BookingStatusValue } from '@alraei/shared';
import { Alert, BOOKING_STATUS_TONES, Badge, Button, Spinner, TextField } from '@alraei/ui';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PageHeader, Panel, SimpleTable } from '../components/layout';
import { api, errorMessage } from '../lib/api';
import { can, useAuth } from '../lib/auth';
import { dateTime, money } from '../lib/format';

interface PatientRow {
  id: string;
  phone: string | null;
  patientCode: string;
  profiles: { id: string; fullName: string; relation: string }[];
  _count: { bookings: number };
}

export function PatientsPage() {
  const { t } = useTranslation();
  const [q, setQ] = useState('');
  const term = q.trim();
  const res = useQuery({
    enabled: term.length >= 2,
    queryKey: ['patients', term],
    queryFn: () => api<PatientRow[]>(`/admin/patients?q=${encodeURIComponent(term)}`),
  });
  return (
    <>
      <PageHeader title={t('patients.title')} />
      <Panel>
        <TextField
          label={t('patients.search')}
          hint={t('patients.hint')}
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        {term.length >= 2 ? (
          res.isLoading ? (
            <Spinner className="mt-4 text-brand" />
          ) : res.data && res.data.length ? (
            <ul className="mt-4 divide-y divide-line">
              {res.data.map((p) => (
                <li key={p.id}>
                  <Link
                    to="/patients/$id"
                    params={{ id: p.id }}
                    className="flex min-h-14 flex-wrap items-center justify-between gap-2 py-3 hover:bg-surface"
                  >
                    <span>
                      <span className="font-medium text-navy">
                        {p.profiles.map((x) => x.fullName).join('، ')}
                      </span>
                      <span className="block text-xs text-muted">
                        {p.patientCode} <span dir="ltr">{p.phone}</span>
                      </span>
                    </span>
                    <Badge>{t('patients.visits', { count: p._count.bookings })}</Badge>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 text-sm text-muted">{t('patients.noResults')}</p>
          )
        ) : null}
      </Panel>
    </>
  );
}

interface PatientFile {
  id: string;
  phone: string | null;
  patientCode: string;
  referralCode: string;
  profiles: {
    id: string;
    fullName: string;
    relation: string;
    sex: string | null;
    birthDate: string | null;
    isActive: boolean;
  }[];
  bookings: {
    id: string;
    code: string;
    status: BookingStatusValue;
    scheduledAt: string;
    total: number;
    profile: { fullName: string };
    items: { nameSnapshot: string }[];
    reports: { id: string; status: string; firstViewedAt: string | null }[];
  }[];
  messages: {
    id: string;
    channel: string;
    templateKey: string;
    status: string;
    createdAt: string;
    error: string | null;
  }[];
  consents: Record<string, boolean>;
}

export function PatientDetailPage({ id }: { id: string }) {
  const { t } = useTranslation();
  const { me } = useAuth();
  const navigate = useNavigate();
  const q = useQuery({
    queryKey: ['patient', id],
    queryFn: () => api<PatientFile>(`/admin/patients/${id}`),
  });
  const [mode, setMode] = useState<'ANONYMIZE' | 'HARD_DELETE' | null>(null);
  const [confirm, setConfirm] = useState('');
  const del = useMutation({
    mutationFn: (m: string) => api(`/admin/patients/${id}/delete`, 'POST', { mode: m }),
    onSuccess: () => void navigate({ to: '/patients' }),
  });

  const p = q.data;
  if (!p)
    return q.error ? (
      <Alert tone="error">{errorMessage(q.error)}</Alert>
    ) : (
      <Spinner className="size-8 text-brand" />
    );

  return (
    <>
      <Link
        to="/patients"
        className="mb-2 inline-flex min-h-touch items-center text-sm text-muted hover:text-navy"
      >
        {t('patients.title')}
      </Link>
      <PageHeader
        title={p.profiles.find((x) => x.relation === 'SELF')?.fullName ?? p.patientCode}
        actions={
          <span className="text-sm text-muted">
            {p.patientCode} <span dir="ltr">{p.phone}</span>
          </span>
        }
      />
      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <div className="min-w-0 space-y-6">
          <Panel title={t('patients.visitsTitle')}>
            <SimpleTable
              head={[
                t('bookings.time'),
                t('bookings.patient'),
                t('bookings.tests'),
                t('bookings.total'),
                t('bookings.status'),
              ]}
              empty={p.bookings.length === 0}
            >
              {p.bookings.map((b) => (
                <tr key={b.id} className="hover:bg-surface">
                  <td className="px-5 py-3 whitespace-nowrap">
                    <Link to="/bookings/$id" params={{ id: b.id }} className="text-brand">
                      {dateTime(b.scheduledAt)}
                    </Link>
                  </td>
                  <td className="px-5 py-3">{b.profile.fullName}</td>
                  <td className="px-5 py-3 text-muted">
                    {b.items.map((i) => i.nameSnapshot).join('، ')}
                  </td>
                  <td className="px-5 py-3">{money(b.total)}</td>
                  <td className="px-5 py-3">
                    <Badge tone={BOOKING_STATUS_TONES[b.status]}>
                      {BOOKING_STATUS_LABELS[b.status]}
                    </Badge>
                  </td>
                </tr>
              ))}
            </SimpleTable>
          </Panel>
          <Panel title={t('patients.messages')}>
            <SimpleTable
              head={[t('bookings.time'), t('patients.messages'), 'القناة', t('bookings.status')]}
              empty={p.messages.length === 0}
            >
              {p.messages.map((m) => (
                <tr key={m.id}>
                  <td className="px-5 py-2.5 whitespace-nowrap">{dateTime(m.createdAt)}</td>
                  <td className="px-5 py-2.5">{t(`settings.template_${m.templateKey}`)}</td>
                  <td className="px-5 py-2.5">{m.channel}</td>
                  <td className="px-5 py-2.5">
                    <Badge
                      tone={
                        m.status === 'FAILED'
                          ? 'danger'
                          : m.status === 'READ'
                            ? 'success'
                            : 'neutral'
                      }
                    >
                      {m.status}
                    </Badge>
                    {m.error ? <span className="block text-xs text-blood">{m.error}</span> : null}
                  </td>
                </tr>
              ))}
            </SimpleTable>
          </Panel>
        </div>
        <div className="min-w-0 space-y-6">
          <Panel title={t('patients.family')}>
            <ul className="space-y-2 text-sm">
              {p.profiles.map((x) => (
                <li key={x.id} className={x.isActive ? '' : 'text-muted line-through'}>
                  <span className="font-medium text-navy">{x.fullName}</span>
                  <span className="text-muted"> ({x.relation})</span>
                </li>
              ))}
            </ul>
          </Panel>
          <Panel title={t('patients.consents')}>
            <ul className="space-y-2 text-sm">
              {Object.entries(p.consents).map(([k, v]) => (
                <li key={k} className="flex justify-between">
                  {t(`patients.${k}`)}
                  <Badge tone={v ? 'success' : 'neutral'}>{v ? t('common.yes') : '—'}</Badge>
                </li>
              ))}
            </ul>
          </Panel>
          {can.admin(me?.role) ? (
            <Panel title={t('patients.delete')}>
              <div className="space-y-3 text-sm">
                {(['ANONYMIZE', 'HARD_DELETE'] as const).map((m) => (
                  <label
                    key={m}
                    className="flex cursor-pointer gap-3 rounded-xl border border-line p-3"
                  >
                    <input
                      type="radio"
                      name="mode"
                      checked={mode === m}
                      onChange={() => setMode(m)}
                      className="mt-1 accent-blood"
                    />
                    <span>
                      <span className="font-medium text-navy">
                        {m === 'ANONYMIZE' ? t('patients.anonymize') : t('patients.hardDelete')}
                      </span>
                      <span className="block text-xs text-muted">
                        {m === 'ANONYMIZE'
                          ? t('patients.anonymizeHint')
                          : t('patients.hardDeleteHint')}
                      </span>
                    </span>
                  </label>
                ))}
                {mode ? (
                  <>
                    <TextField
                      label={t('patients.confirmDelete')}
                      value={confirm}
                      onChange={(e) => setConfirm(e.target.value)}
                      dir="ltr"
                    />
                    <Button
                      className="w-full bg-blood hover:bg-blood/90"
                      disabled={confirm !== p.patientCode || del.isPending}
                      onClick={() => del.mutate(mode)}
                    >
                      {t('patients.delete')}
                    </Button>
                    {del.error ? <Alert tone="error">{errorMessage(del.error)}</Alert> : null}
                  </>
                ) : null}
              </div>
            </Panel>
          ) : null}
        </div>
      </div>
    </>
  );
}
