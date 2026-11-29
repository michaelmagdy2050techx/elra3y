import { addDays, BOOKING_STATUS_LABELS, BOOKING_STATUSES, toZoned } from '@alraei/shared';
import { BOOKING_STATUS_TONES, Badge, Button, Segmented, Spinner, cn } from '@alraei/ui';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from '@tanstack/react-table';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PageHeader, Panel } from '../components/layout';
import { api } from '../lib/api';
import { dateTime, money, time } from '../lib/format';

export interface AdminBooking {
  id: string;
  code: string;
  status: keyof typeof BOOKING_STATUS_LABELS;
  scheduledAt: string;
  locationType: 'BRANCH' | 'HOME';
  total: number;
  paymentStatus: string;
  profile: { fullName: string };
  account: { phone: string | null; patientCode: string };
  zone: { name: string } | null;
  branch: { name: string };
  technician: { id: string; fullName: string } | null;
  items: { nameSnapshot: string }[];
}

const col = createColumnHelper<AdminBooking>();
const WEEKDAYS = ['الأحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت'];

export function BookingsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const today = toZoned(new Date()).date;
  const [view, setView] = useState<'table' | 'calendar'>('table');
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(addDays(today, 7));
  const [status, setStatus] = useState('');
  const [location, setLocation] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [weekStart, setWeekStart] = useState(today);

  const params = new URLSearchParams();
  if (view === 'calendar') {
    params.set('from', weekStart);
    params.set('to', addDays(weekStart, 6));
    params.set('pageSize', '200');
  } else {
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    params.set('page', String(page));
  }
  if (status) params.set('status', status);
  if (location) params.set('locationType', location);
  if (q.trim().length >= 2) params.set('q', q.trim());

  const query = useQuery({
    queryKey: ['bookings', params.toString()],
    queryFn: () =>
      api<{ items: AdminBooking[]; total: number; page: number; pageSize: number }>(
        `/admin/bookings?${params}`,
      ),
    placeholderData: (prev) => prev,
  });

  const columns = useMemo(
    () => [
      col.accessor('scheduledAt', {
        header: t('bookings.time'),
        cell: (c) => <span className="whitespace-nowrap">{dateTime(c.getValue())}</span>,
      }),
      col.accessor((r) => r.profile.fullName, {
        id: 'patient',
        header: t('bookings.patient'),
        cell: (c) => (
          <>
            <span className="font-medium text-navy">{c.getValue()}</span>
            <span dir="ltr" className="block text-xs text-muted">
              {c.row.original.code}
            </span>
          </>
        ),
      }),
      col.accessor((r) => r.items.map((i) => i.nameSnapshot).join('، '), {
        id: 'tests',
        header: t('bookings.tests'),
        cell: (c) => <span className="text-muted">{c.getValue()}</span>,
      }),
      col.accessor('locationType', {
        header: t('bookings.location'),
        cell: (c) =>
          c.getValue() === 'HOME' ? (
            <>
              {t('bookings.atHome')}
              <span className="block text-xs text-muted">
                {c.row.original.technician?.fullName ?? '—'}
              </span>
            </>
          ) : (
            c.row.original.branch.name
          ),
      }),
      col.accessor('total', {
        header: t('bookings.total'),
        cell: (c) => <span className="whitespace-nowrap">{money(c.getValue())}</span>,
      }),
      col.accessor('status', {
        header: t('bookings.status'),
        cell: (c) => (
          <Badge tone={BOOKING_STATUS_TONES[c.getValue()]}>
            {BOOKING_STATUS_LABELS[c.getValue()]}
          </Badge>
        ),
      }),
    ],
    [t],
  );
  const table = useReactTable({
    data: query.data?.items ?? [],
    columns,
    getCoreRowModel: getCoreRowModel(),
  });
  const pages = query.data ? Math.max(1, Math.ceil(query.data.total / query.data.pageSize)) : 1;

  const input = 'min-h-touch rounded-xl border border-line bg-white px-3 text-sm';

  return (
    <>
      <PageHeader
        title={t('bookings.title')}
        actions={
          <Segmented
            label={t('bookings.title')}
            value={view}
            onChange={setView}
            options={[
              { value: 'table', label: t('bookings.table') },
              { value: 'calendar', label: t('bookings.calendar') },
            ]}
            className="w-56"
          />
        }
      />
      <Panel>
        <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <input
            type="search"
            aria-label={t('bookings.search')}
            placeholder={t('bookings.search')}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            className={cn(input, 'lg:col-span-2')}
          />
          <select
            aria-label={t('bookings.status')}
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
            className={input}
          >
            <option value="">
              {t('bookings.status')}: {t('common.all')}
            </option>
            {BOOKING_STATUSES.map((s) => (
              <option key={s} value={s}>
                {BOOKING_STATUS_LABELS[s]}
              </option>
            ))}
          </select>
          <select
            aria-label={t('bookings.location')}
            value={location}
            onChange={(e) => {
              setLocation(e.target.value);
              setPage(1);
            }}
            className={input}
          >
            <option value="">
              {t('bookings.location')}: {t('common.all')}
            </option>
            <option value="BRANCH">{t('bookings.atBranch')}</option>
            <option value="HOME">{t('bookings.atHome')}</option>
          </select>
          {view === 'table' ? (
            <div className="flex items-center gap-2">
              <input
                type="date"
                aria-label={t('bookings.from')}
                value={from}
                onChange={(e) => {
                  setFrom(e.target.value);
                  setPage(1);
                }}
                className={cn(input, 'min-w-0 flex-1')}
              />
              <input
                type="date"
                aria-label={t('bookings.to')}
                value={to}
                onChange={(e) => {
                  setTo(e.target.value);
                  setPage(1);
                }}
                className={cn(input, 'min-w-0 flex-1')}
              />
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2">
              <Button
                variant="ghost"
                onClick={() => setWeekStart(addDays(weekStart, -7))}
                aria-label={t('bookings.prevWeek')}
              >
                ›
              </Button>
              <span className="text-sm text-navy">{t('bookings.week', { from: weekStart })}</span>
              <Button
                variant="ghost"
                onClick={() => setWeekStart(addDays(weekStart, 7))}
                aria-label={t('bookings.nextWeek')}
              >
                ‹
              </Button>
            </div>
          )}
        </div>

        {!query.data ? (
          <Spinner className="text-brand" />
        ) : view === 'table' ? (
          <>
            <p className="mb-2 text-sm text-muted">
              {t('bookings.count', { count: query.data.total })}
            </p>
            <div className="-mx-5 overflow-x-auto">
              <table className="w-full min-w-[760px] text-sm">
                <thead className="text-muted">
                  {table.getHeaderGroups().map((g) => (
                    <tr key={g.id} className="border-b border-line">
                      {g.headers.map((h) => (
                        <th key={h.id} scope="col" className="px-5 py-2.5 text-start font-medium">
                          {flexRender(h.column.columnDef.header, h.getContext())}
                        </th>
                      ))}
                    </tr>
                  ))}
                </thead>
                <tbody className="divide-y divide-line">
                  {table.getRowModel().rows.map((row) => (
                    <tr
                      key={row.id}
                      tabIndex={0}
                      onClick={() =>
                        void navigate({ to: '/bookings/$id', params: { id: row.original.id } })
                      }
                      onKeyDown={(e) =>
                        e.key === 'Enter' &&
                        void navigate({ to: '/bookings/$id', params: { id: row.original.id } })
                      }
                      className="cursor-pointer hover:bg-surface focus:bg-surface focus:outline-none"
                    >
                      {row.getVisibleCells().map((cell) => (
                        <td key={cell.id} className="px-5 py-3 align-top">
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {pages > 1 ? (
              <div className="mt-4 flex items-center justify-between">
                <Button variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                  {t('common.prev')}
                </Button>
                <span className="text-sm text-muted">{t('common.page', { page, pages })}</span>
                <Button
                  variant="outline"
                  disabled={page >= pages}
                  onClick={() => setPage(page + 1)}
                >
                  {t('common.next')}
                </Button>
              </div>
            ) : null}
          </>
        ) : (
          <WeekCalendar start={weekStart} bookings={query.data.items} />
        )}
      </Panel>
    </>
  );
}

/** التقويم: كل يوم عمود، والحجوزات مترتبة بالساعة */
function WeekCalendar({ start, bookings }: { start: string; bookings: AdminBooking[] }) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const byDay = new Map<string, AdminBooking[]>();
  for (const b of bookings) {
    const d = toZoned(new Date(b.scheduledAt)).date;
    byDay.set(d, [...(byDay.get(d) ?? []), b]);
  }
  return (
    <div className="-mx-5 overflow-x-auto px-5">
      <div className="grid min-w-[900px] grid-cols-7 gap-2">
        {days.map((d) => {
          const list = (byDay.get(d) ?? []).sort((a, b) =>
            a.scheduledAt.localeCompare(b.scheduledAt),
          );
          const weekday = toZoned(new Date(`${d}T12:00:00Z`)).weekday;
          return (
            <div key={d} className="min-h-40 rounded-xl bg-surface p-2">
              <p className="mb-2 text-center text-sm font-medium text-navy">
                {WEEKDAYS[weekday]} {Number(d.slice(8))}
              </p>
              <ul className="space-y-1.5">
                {list.map((b) => (
                  <li key={b.id}>
                    <Link
                      to="/bookings/$id"
                      params={{ id: b.id }}
                      className={cn(
                        'block rounded-lg border-s-4 bg-white px-2 py-1.5 text-xs',
                        b.locationType === 'HOME' ? 'border-brand' : 'border-navy',
                        b.status === 'CANCELLED' && 'opacity-50 line-through',
                      )}
                    >
                      <span className="font-medium text-navy">{time(b.scheduledAt)}</span>{' '}
                      {b.profile.fullName}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </div>
  );
}
