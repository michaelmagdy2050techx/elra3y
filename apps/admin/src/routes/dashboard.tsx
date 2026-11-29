import { BOOKING_STATUS_LABELS } from '@alraei/shared';
import { Alert, BOOKING_STATUS_TONES, Badge, Button, Segmented, Spinner } from '@alraei/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PageHeader, Panel, SimpleTable } from '../components/layout';
import { api, errorMessage } from '../lib/api';
import { can, useAuth } from '../lib/auth';
import { date, money, time } from '../lib/format';
import { useBranches } from '../lib/use-branches';

interface Dashboard {
  stats: {
    bookings: number;
    homeVisits: number;
    pendingApproval: number;
    unopenedResults: number;
    unopenedAlertDays: number;
    revenueExpected: number | null;
    revenueCollected: number | null;
  };
  todayBookings: {
    id: string;
    code: string;
    scheduledAt: string;
    status: keyof typeof BOOKING_STATUS_LABELS;
    locationType: 'BRANCH' | 'HOME';
    zone: string | null;
    patientName: string;
    phone: string | null;
    items: string[];
    technician: { fullName: string } | null;
  }[];
  pendingResults: {
    reportId: string;
    bookingId: string;
    bookingCode: string;
    patientName: string;
    scheduledAt: string;
    valueCount: number;
    hasPdf: boolean;
  }[];
  topTests: { testId: string; name: string; count: number }[];
  followUps: FollowUp[];
}

interface FollowUp {
  profileId: string;
  patientName: string;
  testId: string;
  testName: string;
  daysOverdue: number;
  marketingConsent: boolean;
  lastReminderAt: string | null;
}

export function DashboardPage() {
  const { t } = useTranslation();
  const { me } = useAuth();
  const qc = useQueryClient();
  const branches = useBranches();
  const [branchId, setBranchId] = useState('');
  const [filter, setFilter] = useState<'ALL' | 'BRANCH' | 'HOME'>('ALL');
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const q = useQuery({
    queryKey: ['dashboard', branchId],
    queryFn: () => api<Dashboard>(`/admin/dashboard${branchId ? `?branchId=${branchId}` : ''}`),
    refetchInterval: 60_000,
  });

  const approve = useMutation({
    mutationFn: (bookingId: string) => api(`/admin/bookings/${bookingId}/report/approve`, 'POST'),
    onSuccess: () => {
      setNotice({ tone: 'success', text: t('dashboard.approved') });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err) => setNotice({ tone: 'error', text: errorMessage(err) }),
  });
  const remind = useMutation({
    mutationFn: (f: FollowUp) =>
      api('/admin/follow-ups/remind', 'POST', { profileId: f.profileId, testId: f.testId }),
    onSuccess: () => {
      setNotice({ tone: 'success', text: t('dashboard.reminded') });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err) => setNotice({ tone: 'error', text: errorMessage(err) }),
  });

  const d = q.data;
  const rows = d?.todayBookings.filter((b) => filter === 'ALL' || b.locationType === filter) ?? [];

  return (
    <>
      <PageHeader
        title={t('dashboard.title')}
        actions={
          (branches.data?.length ?? 0) > 1 ? (
            <select
              aria-label={t('common.branch')}
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
              className="min-h-touch rounded-xl border border-line bg-white px-3 text-sm"
            >
              <option value="">{t('common.allBranches')}</option>
              {branches.data?.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          ) : null
        }
      />
      {notice ? (
        <Alert tone={notice.tone} className="mb-4" onClick={() => setNotice(null)}>
          {notice.text}
        </Alert>
      ) : null}
      {!d ? (
        <Spinner className="size-8 text-brand" />
      ) : (
        <div className="space-y-6">
          <dl className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
            <Stat label={t('dashboard.bookings')} value={d.stats.bookings} />
            <Stat label={t('dashboard.homeVisits')} value={d.stats.homeVisits} />
            <Stat
              label={t('dashboard.pending')}
              value={d.stats.pendingApproval}
              tone={d.stats.pendingApproval ? 'warn' : undefined}
            />
            <Stat
              label={t('dashboard.unopened', { days: d.stats.unopenedAlertDays })}
              value={d.stats.unopenedResults}
              tone={d.stats.unopenedResults ? 'warn' : undefined}
            />
            {can.revenue(me?.role) ? (
              <Stat
                label={t('dashboard.revenue')}
                value={money(d.stats.revenueExpected)}
                hint={t('dashboard.collected', { amount: money(d.stats.revenueCollected) })}
              />
            ) : null}
          </dl>

          <Panel
            title={t('dashboard.todayBookings')}
            actions={
              <Segmented
                label={t('dashboard.todayBookings')}
                value={filter}
                onChange={setFilter}
                options={[
                  { value: 'ALL', label: t('dashboard.filterAll') },
                  { value: 'BRANCH', label: t('dashboard.filterBranch') },
                  { value: 'HOME', label: t('dashboard.filterHome') },
                ]}
                className="w-full sm:w-80"
              />
            }
          >
            <SimpleTable
              head={[
                t('bookings.time'),
                t('bookings.patient'),
                t('bookings.tests'),
                t('bookings.location'),
                t('bookings.status'),
              ]}
              empty={rows.length === 0}
            >
              {rows.map((b) => (
                <tr key={b.id} className="hover:bg-surface">
                  <td className="px-5 py-3 whitespace-nowrap">{time(b.scheduledAt)}</td>
                  <td className="px-5 py-3">
                    <Link
                      to="/bookings/$id"
                      params={{ id: b.id }}
                      className="font-medium text-navy hover:text-brand"
                    >
                      {b.patientName}
                    </Link>
                    <span dir="ltr" className="block text-xs text-muted">
                      {b.code}
                    </span>
                  </td>
                  <td className="px-5 py-3 text-muted">{b.items.join('، ')}</td>
                  <td className="px-5 py-3">
                    {b.locationType === 'HOME' ? (
                      <>
                        {t('bookings.atHome')} <span className="text-muted">({b.zone})</span>
                        <span className="block text-xs text-muted">
                          {b.technician?.fullName ?? '—'}
                        </span>
                      </>
                    ) : (
                      t('bookings.atBranch')
                    )}
                  </td>
                  <td className="px-5 py-3">
                    <Badge tone={BOOKING_STATUS_TONES[b.status]}>
                      {BOOKING_STATUS_LABELS[b.status]}
                    </Badge>
                  </td>
                </tr>
              ))}
            </SimpleTable>
          </Panel>

          <div className="grid gap-6 xl:grid-cols-2">
            {can.results(me?.role) ? (
              <Panel title={t('dashboard.pendingResults')}>
                {d.pendingResults.length === 0 ? (
                  <p className="text-sm text-muted">{t('dashboard.noPending')}</p>
                ) : (
                  <ul className="divide-y divide-line">
                    {d.pendingResults.map((r) => (
                      <li
                        key={r.reportId}
                        className="flex flex-wrap items-center justify-between gap-3 py-3"
                      >
                        <div>
                          <p className="font-medium text-navy">{r.patientName}</p>
                          <p className="text-xs text-muted">
                            <span dir="ltr">{r.bookingCode}</span>، {date(r.scheduledAt)}
                          </p>
                        </div>
                        <div className="flex gap-2">
                          <Link
                            to="/bookings/$id"
                            params={{ id: r.bookingId }}
                            className="inline-flex min-h-touch items-center rounded-xl border border-line px-4 text-sm text-navy"
                          >
                            {t('dashboard.review')}
                          </Link>
                          {can.approve(me?.role) ? (
                            <Button
                              variant="booking"
                              disabled={approve.isPending}
                              onClick={() => approve.mutate(r.bookingId)}
                            >
                              {t('dashboard.approve')}
                            </Button>
                          ) : null}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
            ) : null}

            <Panel title={t('dashboard.topTests')}>
              {d.topTests.length === 0 ? (
                <p className="text-sm text-muted">{t('common.empty')}</p>
              ) : (
                <ol className="space-y-2.5">
                  {d.topTests.map((x) => (
                    <li
                      key={x.testId}
                      className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 text-sm"
                    >
                      <span className="text-navy">{x.name}</span>
                      <span className="font-medium text-navy">{x.count}</span>
                      <span className="col-span-2 h-1.5 rounded-full bg-surface">
                        <span
                          className="block h-full rounded-full bg-brand"
                          style={{ width: `${(x.count / d.topTests[0]!.count) * 100}%` }}
                        />
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </Panel>
          </div>

          {me?.role !== 'CHEMIST' ? (
            <Panel title={t('dashboard.followUps')}>
              {d.followUps.length === 0 ? (
                <p className="text-sm text-muted">{t('dashboard.noFollowUps')}</p>
              ) : (
                <ul className="divide-y divide-line">
                  {d.followUps.map((f) => (
                    <li
                      key={`${f.profileId}-${f.testId}`}
                      className="flex flex-wrap items-center justify-between gap-3 py-3"
                    >
                      <div>
                        <p className="font-medium text-navy">
                          {f.patientName}{' '}
                          <span className="font-normal text-muted">({f.testName})</span>
                        </p>
                        <p className="text-xs text-muted">
                          {t('dashboard.overdue', { days: f.daysOverdue })}
                          {f.lastReminderAt
                            ? `، ${t('dashboard.lastReminder', { date: date(f.lastReminderAt) })}`
                            : ''}
                        </p>
                      </div>
                      {f.marketingConsent ? (
                        <Button
                          variant="whatsapp"
                          disabled={remind.isPending}
                          onClick={() => remind.mutate(f)}
                        >
                          {t('dashboard.remind')}
                        </Button>
                      ) : (
                        <Badge>{t('dashboard.noConsent')}</Badge>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          ) : null}
        </div>
      )}
    </>
  );
}

function Stat({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: string | number;
  hint?: string;
  tone?: 'warn';
}) {
  return (
    <div
      className={`rounded-card border bg-white p-4 ${tone === 'warn' ? 'border-amber-300' : 'border-line'}`}
    >
      <dt className="text-sm leading-snug text-muted">{label}</dt>
      <dd className="mt-2 text-2xl font-bold text-navy">{value}</dd>
      {hint ? <dd className="mt-1 text-xs text-muted">{hint}</dd> : null}
    </div>
  );
}
