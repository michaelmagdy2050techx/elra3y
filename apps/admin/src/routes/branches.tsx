import { Alert, Badge, Button, Spinner, TextField } from '@alraei/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PageHeader, Panel, SimpleTable } from '../components/layout';
import { api, errorMessage } from '../lib/api';
import { can, useAuth } from '../lib/auth';
import { date, money, toEgp, toPiasters } from '../lib/format';
import { useBranches, type AdminBranch } from '../lib/use-branches';

const DAYS = [6, 0, 1, 2, 3, 4, 5]; // الأسبوع بيبدأ السبت
const NAMES = ['الأحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت'];

type Hours = { weekday: number; opensAt: string; closesAt: string; capacityPerHour: number }[];

interface Zone {
  id: string;
  branchId: string;
  name: string;
  visitFee: number;
  isActive: boolean;
  hours: Hours;
}

export function BranchesPage() {
  const { t } = useTranslation();
  const { me } = useAuth();
  const qc = useQueryClient();
  const branches = useBranches();
  const zones = useQuery({ queryKey: ['zones'], queryFn: () => api<Zone[]>('/admin/home-zones') });
  const [adding, setAdding] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const done = (err?: unknown) => {
    setMsg(
      err
        ? { tone: 'error', text: errorMessage(err) }
        : { tone: 'success', text: t('common.saved') },
    );
    void qc.invalidateQueries({ queryKey: ['branches'] });
    void qc.invalidateQueries({ queryKey: ['zones'] });
  };

  if (!branches.data) return <Spinner className="size-8 text-brand" />;
  return (
    <>
      <PageHeader
        title={t('branches.title')}
        actions={
          can.admin(me?.role) ? (
            <Button onClick={() => setAdding(true)}>{t('branches.add')}</Button>
          ) : null
        }
      />
      {msg ? (
        <Alert tone={msg.tone} className="mb-4" onClick={() => setMsg(null)}>
          {msg.text}
        </Alert>
      ) : null}
      {adding ? (
        <BranchInfo
          branch={null}
          onDone={(e) => {
            setAdding(false);
            done(e);
          }}
        />
      ) : null}
      <div className="space-y-8">
        {branches.data.map((b) => (
          <div key={b.id} className="space-y-4">
            <BranchInfo branch={b} onDone={done} />
            <Panel title={t('branches.hours')}>
              <HoursEditor
                hours={b.hours}
                onSave={(hours) =>
                  api(`/admin/branches/${b.id}/hours`, 'PUT', { hours }).then(() => done(), done)
                }
              />
            </Panel>
            <Closures branch={b} onDone={done} />
            <Zones
              branchId={b.id}
              zones={(zones.data ?? []).filter((z) => z.branchId === b.id)}
              onDone={done}
            />
          </div>
        ))}
      </div>
    </>
  );
}

function BranchInfo({
  branch,
  onDone,
}: {
  branch: AdminBranch | null;
  onDone: (err?: unknown) => void;
}) {
  const { t } = useTranslation();
  const [f, setF] = useState({
    name: branch?.name ?? '',
    address: branch?.address ?? '',
    phones: branch?.phones.join('، ') ?? '',
    mapUrl: branch?.mapUrl ?? '',
  });
  const save = () => {
    const body = {
      name: f.name,
      address: f.address,
      phones: f.phones
        .split(/[,،]/)
        .map((p) => p.trim())
        .filter(Boolean),
      mapUrl: f.mapUrl || null,
    };
    return (
      branch
        ? api(`/admin/branches/${branch.id}`, 'PATCH', body)
        : api('/admin/branches', 'POST', body)
    ).then(() => onDone(), onDone);
  };
  return (
    <Panel
      title={branch?.name ?? t('branches.add')}
      actions={branch && !branch.isActive ? <Badge>{t('common.inactive')}</Badge> : null}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
        className="grid gap-4 md:grid-cols-2"
      >
        <TextField
          label={t('branches.name')}
          value={f.name}
          onChange={(e) => setF({ ...f, name: e.target.value })}
          required
        />
        <TextField
          label={t('branches.phones')}
          value={f.phones}
          onChange={(e) => setF({ ...f, phones: e.target.value })}
          dir="ltr"
        />
        <TextField
          label={t('branches.address')}
          value={f.address}
          onChange={(e) => setF({ ...f, address: e.target.value })}
          required
        />
        <TextField
          label={t('branches.mapUrl')}
          value={f.mapUrl}
          onChange={(e) => setF({ ...f, mapUrl: e.target.value })}
          dir="ltr"
          type="url"
        />
        <div>
          <Button type="submit">{t('common.save')}</Button>
        </div>
      </form>
    </Panel>
  );
}

/** مواعيد الأسبوع: اليوم اللي متعلّم إجازة مبيظهرش فيه مواعيد */
export function HoursEditor({
  hours,
  onSave,
}: {
  hours: Hours;
  onSave: (hours: Hours) => Promise<unknown>;
}) {
  const { t } = useTranslation();
  const [rows, setRows] = useState(() =>
    DAYS.map((weekday) => {
      const h = hours.find((x) => x.weekday === weekday);
      return {
        weekday,
        off: !h,
        opensAt: h?.opensAt ?? '08:00',
        closesAt: h?.closesAt ?? '20:00',
        capacityPerHour: String(h?.capacityPerHour ?? 3),
      };
    }),
  );
  const upd = (i: number, patch: Partial<(typeof rows)[number]>) =>
    setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const cell = 'min-h-touch rounded-lg border border-line px-2 disabled:bg-surface';
  return (
    <div className="space-y-4">
      <div className="-mx-5 overflow-x-auto px-5">
        <table className="w-full min-w-[520px] text-sm">
          <thead className="text-muted">
            <tr>
              {[
                t('branches.weekday'),
                t('branches.open'),
                t('branches.close'),
                t('branches.capacity'),
                t('branches.dayOff'),
              ].map((h) => (
                <th key={h} className="px-1 py-2 text-start font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.weekday}>
                <th scope="row" className="px-1 py-1 text-start font-medium text-navy">
                  {NAMES[r.weekday]}
                </th>
                <td className="p-1">
                  <input
                    aria-label={`${NAMES[r.weekday]} ${t('branches.open')}`}
                    type="time"
                    className={cell}
                    disabled={r.off}
                    value={r.opensAt}
                    onChange={(e) => upd(i, { opensAt: e.target.value })}
                  />
                </td>
                <td className="p-1">
                  <input
                    aria-label={`${NAMES[r.weekday]} ${t('branches.close')}`}
                    type="time"
                    className={cell}
                    disabled={r.off}
                    value={r.closesAt}
                    onChange={(e) => upd(i, { closesAt: e.target.value })}
                  />
                </td>
                <td className="p-1">
                  <input
                    aria-label={`${NAMES[r.weekday]} ${t('branches.capacity')}`}
                    type="number"
                    min="0"
                    className={`${cell} w-20`}
                    disabled={r.off}
                    value={r.capacityPerHour}
                    onChange={(e) => upd(i, { capacityPerHour: e.target.value })}
                  />
                </td>
                <td className="p-1">
                  <input
                    aria-label={`${NAMES[r.weekday]} ${t('branches.dayOff')}`}
                    type="checkbox"
                    className="size-5 accent-brand"
                    checked={r.off}
                    onChange={(e) => upd(i, { off: e.target.checked })}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Button
        variant="outline"
        onClick={() =>
          onSave(
            rows
              .filter((r) => !r.off)
              .map((r) => ({
                weekday: r.weekday,
                opensAt: r.opensAt,
                closesAt: r.closesAt,
                capacityPerHour: Number(r.capacityPerHour),
              })),
          )
        }
      >
        {t('branches.saveHours')}
      </Button>
    </div>
  );
}

function Closures({ branch, onDone }: { branch: AdminBranch; onDone: (err?: unknown) => void }) {
  const { t } = useTranslation();
  const [day, setDay] = useState('');
  const [reason, setReason] = useState('');
  return (
    <Panel title={t('branches.closures')}>
      <ul className="mb-4 space-y-2 text-sm">
        {branch.closures.map((c) => (
          <li key={c.id} className="flex items-center justify-between gap-3">
            <span>
              {date(c.date)} {c.reason ? <span className="text-muted">({c.reason})</span> : null}
            </span>
            <button
              type="button"
              className="min-h-touch text-blood"
              onClick={() =>
                api(`/admin/branches/${branch.id}/closures/${c.id}`, 'DELETE').then(
                  () => onDone(),
                  onDone,
                )
              }
            >
              {t('common.delete')}
            </button>
          </li>
        ))}
      </ul>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void api(`/admin/branches/${branch.id}/closures`, 'POST', {
            date: day,
            reason: reason || null,
          }).then(() => {
            setDay('');
            setReason('');
            onDone();
          }, onDone);
        }}
        className="flex flex-wrap items-end gap-2"
      >
        <TextField
          label={t('branches.closureDate')}
          type="date"
          value={day}
          onChange={(e) => setDay(e.target.value)}
          required
        />
        <TextField
          label={t('branches.closureReason')}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
        <Button type="submit" variant="outline">
          {t('branches.addClosure')}
        </Button>
      </form>
    </Panel>
  );
}

function Zones({
  branchId,
  zones,
  onDone,
}: {
  branchId: string;
  zones: Zone[];
  onDone: (err?: unknown) => void;
}) {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [fee, setFee] = useState('');
  const [hoursFor, setHoursFor] = useState<string | null>(null);
  return (
    <Panel title={t('branches.zones')}>
      <SimpleTable
        head={[t('branches.zoneName'), t('branches.visitFee'), '', '']}
        empty={zones.length === 0}
      >
        {zones.map((z) => (
          <ZoneRow
            key={z.id}
            zone={z}
            onDone={onDone}
            onHours={() => setHoursFor(hoursFor === z.id ? null : z.id)}
          />
        ))}
      </SimpleTable>
      {hoursFor ? (
        <div className="mt-4 rounded-xl bg-surface p-4">
          <HoursEditor
            key={hoursFor}
            hours={zones.find((z) => z.id === hoursFor)?.hours ?? []}
            onSave={(hours) =>
              api(`/admin/home-zones/${hoursFor}/hours`, 'PUT', { hours }).then(() => {
                setHoursFor(null);
                onDone();
              }, onDone)
            }
          />
        </div>
      ) : null}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void api('/admin/home-zones', 'POST', { branchId, name, visitFee: toPiasters(fee) }).then(
            () => {
              setName('');
              setFee('');
              onDone();
            },
            onDone,
          );
        }}
        className="mt-4 flex flex-wrap items-end gap-2"
      >
        <TextField
          label={t('branches.zoneName')}
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
        <TextField
          label={t('branches.visitFee')}
          type="number"
          min="0"
          value={fee}
          onChange={(e) => setFee(e.target.value)}
          required
        />
        <Button type="submit" variant="outline">
          {t('branches.addZone')}
        </Button>
      </form>
    </Panel>
  );
}

function ZoneRow({
  zone,
  onDone,
  onHours,
}: {
  zone: Zone;
  onDone: (err?: unknown) => void;
  onHours: () => void;
}) {
  const { t } = useTranslation();
  const [fee, setFee] = useState(toEgp(zone.visitFee));
  const save = useMutation({
    mutationFn: (body: object) => api(`/admin/home-zones/${zone.id}`, 'PATCH', body),
    onSuccess: () => onDone(),
    onError: onDone,
  });
  return (
    <tr className={zone.isActive ? '' : 'opacity-50'}>
      <td className="px-5 py-2 font-medium text-navy">{zone.name}</td>
      <td className="px-5 py-2">
        <input
          aria-label={`${t('branches.visitFee')} ${zone.name}`}
          type="number"
          min="0"
          value={fee}
          onChange={(e) => setFee(e.target.value)}
          onBlur={() =>
            toPiasters(fee) !== zone.visitFee && save.mutate({ visitFee: toPiasters(fee) })
          }
          className="min-h-touch w-28 rounded-lg border border-line px-2"
        />
        <span className="ms-2 text-xs text-muted">{money(zone.visitFee)}</span>
      </td>
      <td className="px-5 py-2">
        <button type="button" className="min-h-touch text-brand" onClick={onHours}>
          {t('branches.hours')}
        </button>
      </td>
      <td className="px-5 py-2">
        <button
          type="button"
          className="min-h-touch"
          onClick={() => save.mutate({ isActive: !zone.isActive })}
        >
          {zone.isActive ? (
            <Badge tone="success">{t('common.active')}</Badge>
          ) : (
            <Badge>{t('common.inactive')}</Badge>
          )}
        </button>
      </td>
    </tr>
  );
}
