import {
  Alert,
  Badge,
  Button,
  SelectField,
  Spinner,
  TextAreaField,
  TextField,
  cn,
} from '@alraei/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PageHeader, Panel, SimpleTable } from '../components/layout';
import { api, errorMessage } from '../lib/api';
import { date, money, toEgp, toPiasters } from '../lib/format';

interface Pkg {
  id: string;
  slug: string;
  name: string;
  tagline: string | null;
  description: string | null;
  price: number;
  order: number;
  isActive: boolean;
  items: { testId: string; test: { id: string; nameAr: string; price: number } }[];
}
interface TestLite {
  id: string;
  nameAr: string;
  price: number;
  isActive: boolean;
}
interface Coupon {
  id: string;
  code: string;
  type: 'PERCENT' | 'FIXED';
  value: number;
  maxUses: number | null;
  usedCount: number;
  minSubtotal: number | null;
  expiresAt: string | null;
  isActive: boolean;
}

export function PackagesPage() {
  const { t } = useTranslation();
  const pkgs = useQuery({ queryKey: ['packages'], queryFn: () => api<Pkg[]>('/admin/packages') });
  const tests = useQuery({ queryKey: ['tests'], queryFn: () => api<TestLite[]>('/admin/tests') });
  const [editing, setEditing] = useState<Pkg | 'new' | null>(null);
  return (
    <>
      <PageHeader
        title={t('packages.title')}
        actions={<Button onClick={() => setEditing('new')}>{t('packages.add')}</Button>}
      />
      {editing ? (
        <PackageForm
          pkg={editing === 'new' ? null : editing}
          tests={(tests.data ?? []).filter((x) => x.isActive)}
          onClose={() => setEditing(null)}
        />
      ) : null}
      <Panel>
        {!pkgs.data ? (
          <Spinner className="text-brand" />
        ) : (
          <SimpleTable
            head={[t('packages.name'), t('packages.tests'), t('packages.price'), '']}
            empty={pkgs.data.length === 0}
          >
            {pkgs.data.map((p) => {
              const total = p.items.reduce((s, i) => s + i.test.price, 0);
              return (
                <tr key={p.id} className={p.isActive ? '' : 'opacity-50'}>
                  <td className="px-5 py-3 font-medium text-navy">{p.name}</td>
                  <td className="px-5 py-3 text-muted">
                    {p.items.map((i) => i.test.nameAr).join('، ')}
                  </td>
                  <td className="px-5 py-3 whitespace-nowrap">
                    {money(p.price)}
                    <span className="block text-xs text-muted">
                      {t('packages.testsTotal', { amount: money(total) })}
                    </span>
                  </td>
                  <td className="px-5 py-3">
                    <button
                      type="button"
                      className="min-h-touch text-brand"
                      onClick={() => setEditing(p)}
                    >
                      {t('common.edit')}
                    </button>
                  </td>
                </tr>
              );
            })}
          </SimpleTable>
        )}
      </Panel>
      <Coupons />
    </>
  );
}

function PackageForm({
  pkg,
  tests,
  onClose,
}: {
  pkg: Pkg | null;
  tests: TestLite[];
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [f, setF] = useState({
    name: pkg?.name ?? '',
    tagline: pkg?.tagline ?? '',
    description: pkg?.description ?? '',
    price: pkg ? toEgp(pkg.price) : '',
    order: String(pkg?.order ?? 0),
    isActive: pkg?.isActive ?? true,
  });
  const [ids, setIds] = useState<Set<string>>(new Set(pkg?.items.map((i) => i.testId) ?? []));
  const total = tests.filter((x) => ids.has(x.id)).reduce((s, x) => s + x.price, 0);
  const save = useMutation({
    mutationFn: () => {
      const body = {
        name: f.name,
        tagline: f.tagline || null,
        description: f.description || null,
        price: toPiasters(f.price),
        order: Number(f.order),
        isActive: f.isActive,
        testIds: [...ids],
      };
      return pkg
        ? api(`/admin/packages/${pkg.id}`, 'PATCH', body)
        : api('/admin/packages', 'POST', body);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['packages'] });
      onClose();
    },
  });
  return (
    <Panel title={pkg?.name ?? t('packages.add')} className="mb-6">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
        className="grid gap-4 md:grid-cols-3"
      >
        <TextField
          label={t('packages.name')}
          value={f.name}
          onChange={(e) => setF({ ...f, name: e.target.value })}
          required
        />
        <TextField
          label={t('packages.price')}
          type="number"
          min="0"
          step="0.01"
          value={f.price}
          onChange={(e) => setF({ ...f, price: e.target.value })}
          hint={t('packages.testsTotal', { amount: money(total) })}
          required
        />
        <TextField
          label={t('packages.order')}
          type="number"
          min="0"
          value={f.order}
          onChange={(e) => setF({ ...f, order: e.target.value })}
        />
        <TextField
          label={t('packages.tagline')}
          value={f.tagline}
          onChange={(e) => setF({ ...f, tagline: e.target.value })}
          className="md:col-span-2"
        />
        <SelectField
          label={t('common.active')}
          value={f.isActive ? '1' : '0'}
          onChange={(e) => setF({ ...f, isActive: e.target.value === '1' })}
        >
          <option value="1">{t('common.active')}</option>
          <option value="0">{t('common.inactive')}</option>
        </SelectField>
        <TextAreaField
          label={t('packages.description')}
          value={f.description}
          onChange={(e) => setF({ ...f, description: e.target.value })}
          className="md:col-span-3"
        />
        <fieldset className="md:col-span-3">
          <legend className="mb-2 text-sm font-medium text-navy">{t('packages.tests')}</legend>
          <div className="flex flex-wrap gap-2">
            {tests.map((x) => (
              <button
                key={x.id}
                type="button"
                aria-pressed={ids.has(x.id)}
                onClick={() => {
                  const next = new Set(ids);
                  if (next.has(x.id)) next.delete(x.id);
                  else next.add(x.id);
                  setIds(next);
                }}
                className={cn(
                  'min-h-touch rounded-xl border px-3 text-sm',
                  ids.has(x.id) ? 'border-brand bg-brand/10 text-brand' : 'border-line text-navy',
                )}
              >
                {x.nameAr}
              </button>
            ))}
          </div>
        </fieldset>
        {save.error ? (
          <Alert tone="error" className="md:col-span-3">
            {errorMessage(save.error)}
          </Alert>
        ) : null}
        <div className="flex gap-2 md:col-span-3">
          <Button type="submit" disabled={save.isPending || ids.size === 0}>
            {t('common.save')}
          </Button>
          <Button type="button" variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
        </div>
      </form>
    </Panel>
  );
}

function Coupons() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['coupons'], queryFn: () => api<Coupon[]>('/admin/coupons') });
  const [f, setF] = useState({
    code: '',
    type: 'PERCENT',
    value: '',
    maxUses: '',
    expiresAt: '',
    minSubtotal: '',
  });
  const add = useMutation({
    mutationFn: () =>
      api('/admin/coupons', 'POST', {
        code: f.code,
        type: f.type,
        value: f.type === 'PERCENT' ? Number(f.value) : toPiasters(f.value),
        maxUses: f.maxUses ? Number(f.maxUses) : null,
        expiresAt: f.expiresAt || null,
        minSubtotal: f.minSubtotal ? toPiasters(f.minSubtotal) : null,
      }),
    onSuccess: () => {
      setF({ code: '', type: 'PERCENT', value: '', maxUses: '', expiresAt: '', minSubtotal: '' });
      void qc.invalidateQueries({ queryKey: ['coupons'] });
    },
  });
  const toggle = useMutation({
    mutationFn: (c: Coupon) => api(`/admin/coupons/${c.id}`, 'PATCH', { isActive: !c.isActive }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['coupons'] }),
  });
  return (
    <Panel title={t('packages.coupons')} className="mt-6">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          add.mutate();
        }}
        className="mb-5 grid gap-3 sm:grid-cols-3 lg:grid-cols-7 lg:items-end"
      >
        <TextField
          label={t('packages.couponCode')}
          value={f.code}
          onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })}
          dir="ltr"
          required
        />
        <SelectField
          label={t('packages.couponType')}
          value={f.type}
          onChange={(e) => setF({ ...f, type: e.target.value })}
        >
          <option value="PERCENT">{t('packages.PERCENT')}</option>
          <option value="FIXED">{t('packages.FIXED')}</option>
        </SelectField>
        <TextField
          label={t('packages.value')}
          type="number"
          min="1"
          value={f.value}
          onChange={(e) => setF({ ...f, value: e.target.value })}
          required
        />
        <TextField
          label={t('packages.maxUses')}
          type="number"
          min="1"
          value={f.maxUses}
          onChange={(e) => setF({ ...f, maxUses: e.target.value })}
        />
        <TextField
          label={t('packages.minSubtotal')}
          type="number"
          min="0"
          value={f.minSubtotal}
          onChange={(e) => setF({ ...f, minSubtotal: e.target.value })}
        />
        <TextField
          label={t('packages.expiresAt')}
          type="date"
          value={f.expiresAt}
          onChange={(e) => setF({ ...f, expiresAt: e.target.value })}
        />
        <Button type="submit">{t('packages.addCoupon')}</Button>
      </form>
      {add.error ? (
        <Alert tone="error" className="mb-3">
          {errorMessage(add.error)}
        </Alert>
      ) : null}
      <SimpleTable
        head={[
          t('packages.couponCode'),
          t('packages.value'),
          t('packages.maxUses'),
          t('packages.expiresAt'),
          '',
        ]}
        empty={(q.data ?? []).length === 0}
      >
        {(q.data ?? []).map((c) => (
          <tr key={c.id} className={c.isActive ? '' : 'opacity-50'}>
            <td dir="ltr" className="px-5 py-3 text-end font-mono">
              {c.code}
            </td>
            <td className="px-5 py-3">{c.type === 'PERCENT' ? `${c.value}%` : money(c.value)}</td>
            <td className="px-5 py-3">
              {t('packages.used', { used: c.usedCount })} / {c.maxUses ?? '∞'}
            </td>
            <td className="px-5 py-3">{c.expiresAt ? date(c.expiresAt) : '—'}</td>
            <td className="px-5 py-3">
              <button
                type="button"
                className="min-h-touch text-brand"
                onClick={() => toggle.mutate(c)}
              >
                {c.isActive ? (
                  <Badge tone="success">{t('common.active')}</Badge>
                ) : (
                  <Badge>{t('common.inactive')}</Badge>
                )}
              </button>
            </td>
          </tr>
        ))}
      </SimpleTable>
    </Panel>
  );
}
