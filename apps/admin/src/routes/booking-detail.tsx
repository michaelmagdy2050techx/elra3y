import {
  BOOKING_STATUS_LABELS,
  BOOKING_TRANSITIONS,
  type BookingStatusValue,
} from '@alraei/shared';
import {
  Alert,
  BOOKING_STATUS_TONES,
  Badge,
  Button,
  FLAG_LABELS,
  FLAG_TONES,
  Spinner,
  TextField,
  cn,
} from '@alraei/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PageHeader, Panel } from '../components/layout';
import { api, download, errorMessage } from '../lib/api';
import { can, useAuth } from '../lib/auth';
import { date, dateTime, money, time } from '../lib/format';

interface Detail {
  id: string;
  code: string;
  status: BookingStatusValue;
  scheduledAt: string;
  locationType: 'BRANCH' | 'HOME';
  address: string | null;
  addressNotes: string | null;
  notes: string | null;
  subtotal: number;
  visitFee: number;
  discount: number;
  total: number;
  paymentStatus: string;
  branchId: string;
  zoneId: string | null;
  coupon: { code: string } | null;
  profile: { fullName: string; sex: string | null; birthDate: string | null };
  account: { id: string; phone: string | null; patientCode: string };
  branch: { name: string };
  zone: { name: string } | null;
  technician: { id: string; fullName: string } | null;
  items: { nameSnapshot: string; priceSnapshot: number }[];
  statusEvents: {
    id: string;
    to: BookingStatusValue;
    at: string;
    note: string | null;
    staff: { fullName: string } | null;
  }[];
  messages: {
    id: string;
    templateKey: string;
    channel: string;
    status: string;
    createdAt: string;
  }[];
}

export function BookingDetailPage({ id }: { id: string }) {
  const { t } = useTranslation();
  const { me } = useAuth();
  const qc = useQueryClient();
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const q = useQuery({
    queryKey: ['booking', id],
    queryFn: () => api<Detail>(`/admin/bookings/${id}`),
  });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['booking', id] });
    void qc.invalidateQueries({ queryKey: ['report', id] });
  };
  const run = useMutation({
    mutationFn: ({ path, body }: { path: string; body?: unknown }) => api(path, 'POST', body ?? {}),
    onSuccess: () => {
      setNotice({ tone: 'success', text: t('common.saved') });
      refresh();
    },
    onError: (err) => setNotice({ tone: 'error', text: errorMessage(err) }),
  });

  const b = q.data;
  if (!b)
    return q.error ? (
      <Alert tone="error">{errorMessage(q.error)}</Alert>
    ) : (
      <Spinner className="size-8 text-brand" />
    );

  const next = BOOKING_TRANSITIONS[b.status].filter(
    (s) => s !== 'CANCELLED' && s !== 'RESULT_READY',
  );
  const allowedNext =
    me?.role === 'CHEMIST'
      ? next.filter((s) => s === 'IN_LAB')
      : can.manageBookings(me?.role)
        ? next
        : [];
  const active = b.status === 'NEW' || b.status === 'CONFIRMED';

  return (
    <>
      <Link
        to="/bookings"
        className="mb-2 inline-flex min-h-touch items-center text-sm text-muted hover:text-navy"
      >
        {t('booking.back')}
      </Link>
      <PageHeader
        title={b.profile.fullName}
        actions={
          <>
            <span dir="ltr" className="text-sm text-muted">
              {b.code}
            </span>
            <Badge tone={BOOKING_STATUS_TONES[b.status]} className="text-sm">
              {BOOKING_STATUS_LABELS[b.status]}
            </Badge>
          </>
        }
      />
      {notice ? (
        <Alert tone={notice.tone} className="mb-4" onClick={() => setNotice(null)}>
          {notice.text}
        </Alert>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <div className="min-w-0 space-y-6">
          <Panel title={t('booking.details')}>
            <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
              <Row label={t('bookings.time')}>{dateTime(b.scheduledAt)}</Row>
              <Row label={t('bookings.location')}>
                {b.locationType === 'HOME'
                  ? `${t('bookings.atHome')}: ${b.zone?.name ?? ''}`
                  : b.branch.name}
              </Row>
              <Row label={t('booking.phone')}>
                <span dir="ltr">{b.account.phone ?? '—'}</span>
              </Row>
              <Row label={t('booking.patientCode')}>
                <Link to="/patients/$id" params={{ id: b.account.id }} className="text-brand">
                  {b.account.patientCode}
                </Link>
              </Row>
              {b.address ? (
                <Row label={t('booking.address')} wide>
                  {b.address}
                  {b.addressNotes ? (
                    <span className="block text-muted">{b.addressNotes}</span>
                  ) : null}
                </Row>
              ) : null}
              {b.notes ? (
                <Row label={t('booking.notes')} wide>
                  {b.notes}
                </Row>
              ) : null}
            </dl>
            <ul className="mt-5 divide-y divide-line border-t border-line text-sm">
              {b.items.map((i) => (
                <li key={i.nameSnapshot} className="flex justify-between py-2">
                  <span>{i.nameSnapshot}</span>
                  <span>{money(i.priceSnapshot)}</span>
                </li>
              ))}
              {b.visitFee ? (
                <li className="flex justify-between py-2 text-muted">
                  <span>{t('booking.visitFee')}</span>
                  <span>{money(b.visitFee)}</span>
                </li>
              ) : null}
              {b.discount ? (
                <li className="flex justify-between py-2 text-muted">
                  <span>
                    {t('booking.discount')}{' '}
                    {b.coupon ? <span dir="ltr">({b.coupon.code})</span> : null}
                  </span>
                  <span>- {money(b.discount)}</span>
                </li>
              ) : null}
              <li className="flex items-center justify-between py-2 font-bold">
                <span>{t('bookings.total')}</span>
                <span className="flex items-center gap-2">
                  {money(b.total)}
                  <Badge tone={b.paymentStatus === 'PAID' ? 'success' : 'warning'}>
                    {b.paymentStatus === 'PAID' ? t('booking.paid') : t('booking.unpaid')}
                  </Badge>
                </span>
              </li>
            </ul>
          </Panel>

          {can.results(me?.role) ? (
            <ResultsPanel bookingId={b.id} status={b.status} onChanged={refresh} />
          ) : null}
        </div>

        <div className="min-w-0 space-y-6">
          {can.manageBookings(me?.role) || allowedNext.length ? (
            <Panel title={t('booking.actions')}>
              <div className="space-y-4">
                {allowedNext.length ? (
                  <div className="flex flex-wrap gap-2">
                    {allowedNext.map((s) => (
                      <Button
                        key={s}
                        disabled={run.isPending}
                        onClick={() =>
                          run.mutate({ path: `/admin/bookings/${id}/status`, body: { to: s } })
                        }
                      >
                        {BOOKING_STATUS_LABELS[s]}
                      </Button>
                    ))}
                  </div>
                ) : null}
                {can.manageBookings(me?.role) &&
                b.paymentStatus !== 'PAID' &&
                b.status !== 'CANCELLED' ? (
                  <Button
                    variant="outline"
                    onClick={() =>
                      run.mutate({
                        path: `/admin/bookings/${id}/payment`,
                        body: { status: 'PAID' },
                      })
                    }
                  >
                    {t('booking.markPaid')}
                  </Button>
                ) : null}
                {can.manageBookings(me?.role) &&
                b.locationType === 'HOME' &&
                b.status !== 'CANCELLED' ? (
                  <AssignTechnician
                    booking={b}
                    onSave={(technicianId) =>
                      run.mutate({
                        path: `/admin/bookings/${id}/technician`,
                        body: { technicianId },
                      })
                    }
                  />
                ) : null}
                {can.manageBookings(me?.role) && active ? (
                  <>
                    <Reschedule
                      booking={b}
                      onSave={(slotStart) =>
                        run.mutate({
                          path: `/admin/bookings/${id}/reschedule`,
                          body: { slotStart },
                        })
                      }
                    />
                    <CancelBooking
                      onCancel={(reason) =>
                        run.mutate({ path: `/admin/bookings/${id}/cancel`, body: { reason } })
                      }
                    />
                  </>
                ) : null}
              </div>
            </Panel>
          ) : null}

          <Panel title={t('booking.timeline')}>
            <ol className="space-y-3 border-s-2 border-line ps-4 text-sm">
              {b.statusEvents.map((e) => (
                <li key={e.id}>
                  <p className="font-medium text-navy">{BOOKING_STATUS_LABELS[e.to]}</p>
                  <p className="text-xs text-muted">
                    {dateTime(e.at)}
                    {e.staff ? `، ${e.staff.fullName}` : ''}
                  </p>
                  {e.note ? <p className="text-xs text-muted">{e.note}</p> : null}
                </li>
              ))}
            </ol>
          </Panel>

          <Panel title={t('booking.messages')}>
            {b.messages.length === 0 ? (
              <p className="text-sm text-muted">{t('common.empty')}</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {b.messages.map((m) => (
                  <li key={m.id} className="flex flex-wrap items-center justify-between gap-2">
                    <span>{t(`settings.template_${m.templateKey}`)}</span>
                    <span className="flex items-center gap-2 text-xs text-muted">
                      {m.channel}{' '}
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
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </>
  );
}

function Row({
  label,
  children,
  wide,
}: {
  label: string;
  children: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <div className={cn(wide && 'sm:col-span-2')}>
      <dt className="text-muted">{label}</dt>
      <dd className="mt-0.5 text-navy">{children}</dd>
    </div>
  );
}

function AssignTechnician({
  booking,
  onSave,
}: {
  booking: Detail;
  onSave: (id: string | null) => void;
}) {
  const { t } = useTranslation();
  const staff = useQuery({
    queryKey: ['staff'],
    queryFn: () =>
      api<
        {
          id: string;
          fullName: string;
          role: string;
          isActive: boolean;
          branches: { branch: { id: string } }[];
        }[]
      >('/admin/staff'),
  });
  const techs = (staff.data ?? []).filter(
    (s) =>
      s.role === 'HOME_TECHNICIAN' &&
      s.isActive &&
      s.branches.some((x) => x.branch.id === booking.branchId),
  );
  return (
    <label className="block space-y-1.5 text-sm">
      <span className="font-medium text-navy">{t('booking.assign')}</span>
      <select
        value={booking.technician?.id ?? ''}
        onChange={(e) => onSave(e.target.value || null)}
        className="min-h-touch w-full rounded-xl border border-line bg-white px-3"
      >
        <option value="">{t('booking.noTechnician')}</option>
        {techs.map((s) => (
          <option key={s.id} value={s.id}>
            {s.fullName}
          </option>
        ))}
      </select>
    </label>
  );
}

function Reschedule({ booking, onSave }: { booking: Detail; onSave: (slot: string) => void }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [day, setDay] = useState('');
  const [slot, setSlot] = useState('');
  const avail = useQuery({
    enabled: open && !!day,
    queryKey: ['availability', booking.id, day],
    queryFn: () =>
      api<{ date: string; slots: { startsAt: string; time: string }[] }[]>(
        `/public/booking/availability?locationType=${booking.locationType}&locationId=${booking.zoneId ?? booking.branchId}&from=${day}&days=1`,
      ),
  });
  if (!open) {
    return (
      <Button variant="outline" onClick={() => setOpen(true)}>
        {t('booking.reschedule')}
      </Button>
    );
  }
  const slots = avail.data?.[0]?.slots ?? [];
  return (
    <div className="space-y-3 rounded-xl bg-surface p-3">
      <TextField
        label={t('booking.newDate')}
        type="date"
        value={day}
        onChange={(e) => {
          setDay(e.target.value);
          setSlot('');
        }}
      />
      {day && avail.data ? (
        slots.length ? (
          <div className="grid grid-cols-3 gap-2">
            {slots.map((s) => (
              <button
                key={s.startsAt}
                type="button"
                aria-pressed={slot === s.startsAt}
                onClick={() => setSlot(s.startsAt)}
                className={cn(
                  'min-h-touch rounded-lg border text-sm',
                  slot === s.startsAt ? 'border-brand bg-brand text-white' : 'border-line bg-white',
                )}
              >
                {time(s.startsAt)}
              </button>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted">{t('booking.noSlots')}</p>
        )
      ) : null}
      <div className="flex gap-2">
        <Button
          disabled={!slot}
          onClick={() => {
            onSave(slot);
            setOpen(false);
          }}
        >
          {t('booking.saveSlot')}
        </Button>
        <Button variant="ghost" onClick={() => setOpen(false)}>
          {t('common.cancel')}
        </Button>
      </div>
    </div>
  );
}

function CancelBooking({ onCancel }: { onCancel: (reason: string) => void }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  if (!open) {
    return (
      <Button variant="ghost" className="text-blood" onClick={() => setOpen(true)}>
        {t('booking.cancel')}
      </Button>
    );
  }
  return (
    <div className="space-y-3 rounded-xl bg-surface p-3">
      <TextField
        label={t('booking.cancelReason')}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      <div className="flex gap-2">
        <Button
          className="bg-blood hover:bg-blood/90"
          onClick={() => {
            onCancel(reason);
            setOpen(false);
          }}
        >
          {t('booking.confirmCancel')}
        </Button>
        <Button variant="ghost" onClick={() => setOpen(false)}>
          {t('common.cancel')}
        </Button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------- النتيجة

interface ReportView {
  booking: { id: string; code: string; status: BookingStatusValue };
  tests: {
    id: string;
    code: string;
    nameAr: string;
    resultType: 'NUMERIC' | 'TEXT';
    defaultUnit: string | null;
  }[];
  report: {
    id: string;
    status: 'DRAFT' | 'PENDING_APPROVAL' | 'RELEASED';
    releasedAt: string | null;
    pdfFile: { id: string; size: number } | null;
    values: {
      testId: string;
      valueNumeric: number | null;
      valueText: string | null;
      unit: string | null;
      refLow: number | null;
      refHigh: number | null;
      flag: string | null;
    }[];
  } | null;
}

function ResultsPanel({
  bookingId,
  status,
  onChanged,
}: {
  bookingId: string;
  status: BookingStatusValue;
  onChanged: () => void;
}) {
  const { t } = useTranslation();
  const { me } = useAuth();
  const q = useQuery({
    queryKey: ['report', bookingId],
    queryFn: () => api<ReportView>(`/admin/bookings/${bookingId}/report`),
  });
  const [values, setValues] = useState<Record<string, { value: string; unit: string }>>({});
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!q.data) return;
    const init: Record<string, { value: string; unit: string }> = {};
    for (const test of q.data.tests) {
      const v = q.data.report?.values.find((x) => x.testId === test.id);
      init[test.id] = {
        value: v ? String(v.valueNumeric ?? v.valueText ?? '') : '',
        unit: v?.unit ?? test.defaultUnit ?? '',
      };
    }
    setValues(init);
  }, [q.data]);

  if (!q.data)
    return (
      <Panel title={t('booking.results')}>
        <Spinner className="text-brand" />
      </Panel>
    );
  const { tests, report } = q.data;
  const editable = (status === 'SAMPLE_COLLECTED' || status === 'IN_LAB') && can.approve(me?.role);
  const released = report?.status === 'RELEASED';

  async function act(fn: () => Promise<unknown>, okText: string) {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      setMsg({ tone: 'success', text: okText });
      await q.refetch();
      onChanged();
    } catch (err) {
      setMsg({ tone: 'error', text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  function save() {
    const payload = tests
      .filter((x) => values[x.id]?.value.trim())
      .map((x) => {
        const raw = values[x.id]!.value.trim();
        const num = Number(raw);
        return x.resultType === 'NUMERIC' && raw !== '' && Number.isFinite(num)
          ? { testId: x.id, valueNumeric: num, unit: values[x.id]!.unit || null }
          : { testId: x.id, valueText: raw, unit: values[x.id]!.unit || null };
      });
    return act(
      () => api(`/admin/bookings/${bookingId}/report/values`, 'PUT', { values: payload }),
      t('booking.valuesSaved'),
    );
  }

  function upload(file: File) {
    const form = new FormData();
    form.append('file', file);
    return act(
      () => api(`/admin/bookings/${bookingId}/report/pdf`, 'POST', form),
      t('booking.pdfUploaded'),
    );
  }

  return (
    <Panel
      title={t('booking.results')}
      actions={
        released && report?.releasedAt ? (
          <Badge tone="success">{t('booking.released', { date: date(report.releasedAt) })}</Badge>
        ) : null
      }
    >
      {!editable && !report ? <p className="text-sm text-muted">{t('booking.notReady')}</p> : null}
      {editable || report ? (
        <div className="space-y-5">
          <div className="-mx-5 overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="text-muted">
                <tr className="border-b border-line">
                  <th scope="col" className="px-5 py-2 text-start font-medium">
                    {t('bookings.tests')}
                  </th>
                  <th scope="col" className="px-5 py-2 text-start font-medium">
                    {t('booking.value')}
                  </th>
                  <th scope="col" className="px-5 py-2 text-start font-medium">
                    {t('booking.unit')}
                  </th>
                  <th scope="col" className="px-5 py-2 text-start font-medium">
                    {t('booking.flag')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {tests.map((x) => {
                  const saved = report?.values.find((v) => v.testId === x.id);
                  return (
                    <tr key={x.id}>
                      <th scope="row" className="px-5 py-2 text-start font-medium text-navy">
                        {x.nameAr}
                        {saved && (saved.refLow !== null || saved.refHigh !== null) ? (
                          <span className="block text-xs font-normal text-muted">
                            من {saved.refLow ?? '—'} لـ {saved.refHigh ?? '—'}
                          </span>
                        ) : null}
                      </th>
                      <td className="px-5 py-2">
                        <input
                          aria-label={`${t('booking.value')}: ${x.nameAr}`}
                          dir="ltr"
                          inputMode={x.resultType === 'NUMERIC' ? 'decimal' : 'text'}
                          disabled={!editable}
                          value={values[x.id]?.value ?? ''}
                          onChange={(e) =>
                            setValues((v) => ({
                              ...v,
                              [x.id]: { ...v[x.id]!, value: e.target.value },
                            }))
                          }
                          className="min-h-touch w-32 rounded-lg border border-line px-3 disabled:bg-surface"
                        />
                      </td>
                      <td className="px-5 py-2">
                        <input
                          aria-label={`${t('booking.unit')}: ${x.nameAr}`}
                          dir="ltr"
                          disabled={!editable}
                          value={values[x.id]?.unit ?? ''}
                          onChange={(e) =>
                            setValues((v) => ({
                              ...v,
                              [x.id]: { ...v[x.id]!, unit: e.target.value },
                            }))
                          }
                          className="min-h-touch w-24 rounded-lg border border-line px-3 disabled:bg-surface"
                        />
                      </td>
                      <td className="px-5 py-2">
                        {saved?.flag ? (
                          <Badge tone={FLAG_TONES[saved.flag]}>{FLAG_LABELS[saved.flag]}</Badge>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {editable ? (
              <>
                <Button variant="outline" disabled={busy} onClick={save}>
                  {t('booking.saveValues')}
                </Button>
                <label className="inline-flex min-h-touch cursor-pointer items-center rounded-xl border border-line px-4 text-sm font-medium text-navy hover:bg-surface">
                  {t('booking.uploadPdf')}
                  <input
                    type="file"
                    accept="application/pdf"
                    className="sr-only"
                    onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])}
                  />
                </label>
              </>
            ) : null}
            {report?.pdfFile ? (
              <Button
                variant="ghost"
                onClick={() =>
                  void download(
                    `/admin/bookings/${bookingId}/report/pdf`,
                    `${q.data.booking.code}.pdf`,
                  )
                }
              >
                {t('booking.downloadPdf')}
              </Button>
            ) : null}
          </div>
          {editable && report && report.status !== 'RELEASED' ? (
            <div className="space-y-2 rounded-xl bg-surface p-4">
              <p className="text-sm text-muted">{t('booking.approveHint')}</p>
              <Button
                variant="booking"
                disabled={busy}
                onClick={() =>
                  act(
                    () => api(`/admin/bookings/${bookingId}/report/approve`, 'POST'),
                    t('dashboard.approved'),
                  )
                }
              >
                {t('booking.approve')}
              </Button>
            </div>
          ) : null}
          {msg ? <Alert tone={msg.tone}>{msg.text}</Alert> : null}
        </div>
      ) : null}
    </Panel>
  );
}
