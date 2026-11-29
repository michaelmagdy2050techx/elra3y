import { Alert, Badge, Button, SelectField, Spinner, TextAreaField, TextField } from '@alraei/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { PageHeader, Panel, SimpleTable } from '../components/layout';
import { api, errorMessage } from '../lib/api';
import { can, useAuth } from '../lib/auth';
import { money, toEgp, toPiasters } from '../lib/format';

interface Range {
  unit: string;
  sex: 'MALE' | 'FEMALE' | null;
  ageMinDays: number | null;
  ageMaxDays: number | null;
  low: number | null;
  high: number | null;
  text: string | null;
}
interface Test {
  id: string;
  code: string;
  slug: string;
  nameAr: string;
  nameEn: string;
  description: string | null;
  preparation: string | null;
  fastingHours: number;
  turnaroundHours: number;
  price: number;
  resultType: 'NUMERIC' | 'TEXT';
  defaultUnit: string | null;
  retestIntervalDays: number | null;
  isActive: boolean;
  categoryId: string | null;
  category: { name: string } | null;
  referenceRanges: Range[];
}
interface Category {
  id: string;
  name: string;
  slug: string;
}

export function TestsPage() {
  const { t } = useTranslation();
  const { me } = useAuth();
  const tests = useQuery({ queryKey: ['tests'], queryFn: () => api<Test[]>('/admin/tests') });
  const cats = useQuery({
    queryKey: ['categories'],
    queryFn: () => api<Category[]>('/admin/categories'),
  });
  const [editing, setEditing] = useState<Test | 'new' | null>(null);
  const [ranges, setRanges] = useState<Test | null>(null);
  const [q, setQ] = useState('');
  const list = (tests.data ?? []).filter(
    (x) => !q || x.nameAr.includes(q) || x.code.includes(q.toUpperCase()),
  );

  return (
    <>
      <PageHeader
        title={t('tests.title')}
        actions={
          can.admin(me?.role) ? (
            <Button onClick={() => setEditing('new')}>{t('tests.add')}</Button>
          ) : null
        }
      />
      {editing ? (
        <TestForm
          test={editing === 'new' ? null : editing}
          categories={cats.data ?? []}
          onClose={() => setEditing(null)}
        />
      ) : null}
      {ranges ? <RangesEditor test={ranges} onClose={() => setRanges(null)} /> : null}
      <Panel>
        <input
          type="search"
          aria-label={t('common.search')}
          placeholder={t('common.search')}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="mb-4 min-h-touch w-full max-w-sm rounded-xl border border-line px-3 text-sm"
        />
        {!tests.data ? (
          <Spinner className="text-brand" />
        ) : (
          <SimpleTable
            head={[
              t('tests.code'),
              t('tests.nameAr'),
              t('tests.category'),
              t('tests.price'),
              t('tests.fastingHours'),
              t('tests.ranges'),
              '',
            ]}
            empty={list.length === 0}
          >
            {list.map((x) => (
              <tr key={x.id} className={x.isActive ? '' : 'opacity-50'}>
                <td dir="ltr" className="px-5 py-3 text-end font-mono text-xs">
                  {x.code}
                </td>
                <td className="px-5 py-3 font-medium text-navy">
                  {x.nameAr}
                  {!x.isActive ? <Badge className="ms-2">{t('common.inactive')}</Badge> : null}
                </td>
                <td className="px-5 py-3 text-muted">{x.category?.name ?? '—'}</td>
                <td className="px-5 py-3 whitespace-nowrap">{money(x.price)}</td>
                <td className="px-5 py-3">{x.fastingHours || '—'}</td>
                <td className="px-5 py-3">
                  {x.resultType === 'NUMERIC' ? (
                    can.ranges(me?.role) ? (
                      <button
                        type="button"
                        onClick={() => setRanges(x)}
                        className="min-h-touch text-brand"
                      >
                        {x.referenceRanges.length}
                      </button>
                    ) : (
                      x.referenceRanges.length
                    )
                  ) : (
                    '—'
                  )}
                </td>
                <td className="px-5 py-3">
                  {can.admin(me?.role) ? (
                    <button
                      type="button"
                      onClick={() => setEditing(x)}
                      className="min-h-touch text-brand"
                    >
                      {t('common.edit')}
                    </button>
                  ) : null}
                </td>
              </tr>
            ))}
          </SimpleTable>
        )}
      </Panel>
      {can.admin(me?.role) ? <Categories categories={cats.data ?? []} /> : null}
    </>
  );
}

function TestForm({
  test,
  categories,
  onClose,
}: {
  test: Test | null;
  categories: Category[];
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [f, setF] = useState({
    code: test?.code ?? '',
    nameAr: test?.nameAr ?? '',
    nameEn: test?.nameEn ?? '',
    slug: test?.slug ?? '',
    categoryId: test?.categoryId ?? '',
    price: test ? toEgp(test.price) : '',
    fastingHours: String(test?.fastingHours ?? 0),
    turnaroundHours: String(test?.turnaroundHours ?? 24),
    retestIntervalDays: test?.retestIntervalDays ? String(test.retestIntervalDays) : '',
    defaultUnit: test?.defaultUnit ?? '',
    resultType: test?.resultType ?? 'NUMERIC',
    description: test?.description ?? '',
    preparation: test?.preparation ?? '',
    isActive: test?.isActive ?? true,
  });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) =>
    setF({ ...f, [k]: e.target.value });
  const save = useMutation({
    mutationFn: () => {
      const body = {
        code: f.code,
        nameAr: f.nameAr,
        nameEn: f.nameEn,
        slug: f.slug || undefined,
        categoryId: f.categoryId || null,
        price: toPiasters(f.price),
        fastingHours: Number(f.fastingHours),
        turnaroundHours: Number(f.turnaroundHours),
        retestIntervalDays: f.retestIntervalDays ? Number(f.retestIntervalDays) : null,
        defaultUnit: f.defaultUnit || null,
        resultType: f.resultType,
        description: f.description || null,
        preparation: f.preparation || null,
        isActive: f.isActive,
      };
      return test
        ? api(`/admin/tests/${test.id}`, 'PATCH', body)
        : api('/admin/tests', 'POST', body);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['tests'] });
      onClose();
    },
  });
  return (
    <Panel title={test ? test.nameAr : t('tests.add')} className="mb-6">
      <form
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          save.mutate();
        }}
        className="grid gap-4 md:grid-cols-3"
      >
        <TextField
          label={t('tests.code')}
          value={f.code}
          onChange={set('code')}
          dir="ltr"
          required
        />
        <TextField label={t('tests.nameAr')} value={f.nameAr} onChange={set('nameAr')} required />
        <TextField
          label={t('tests.nameEn')}
          value={f.nameEn}
          onChange={set('nameEn')}
          dir="ltr"
          required
        />
        <SelectField label={t('tests.category')} value={f.categoryId} onChange={set('categoryId')}>
          <option value="">—</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </SelectField>
        <TextField
          label={t('tests.price')}
          type="number"
          min="0"
          step="0.01"
          value={f.price}
          onChange={set('price')}
          required
        />
        <TextField label={t('tests.slug')} value={f.slug} onChange={set('slug')} />
        <TextField
          label={t('tests.fastingHours')}
          type="number"
          min="0"
          max="24"
          value={f.fastingHours}
          onChange={set('fastingHours')}
        />
        <TextField
          label={t('tests.turnaroundHours')}
          type="number"
          min="1"
          value={f.turnaroundHours}
          onChange={set('turnaroundHours')}
        />
        <TextField
          label={t('tests.retestIntervalDays')}
          type="number"
          min="1"
          value={f.retestIntervalDays}
          onChange={set('retestIntervalDays')}
        />
        <SelectField
          label={t('tests.resultType')}
          value={f.resultType}
          onChange={set('resultType')}
        >
          <option value="NUMERIC">{t('tests.NUMERIC')}</option>
          <option value="TEXT">{t('tests.TEXT')}</option>
        </SelectField>
        <TextField
          label={t('tests.defaultUnit')}
          value={f.defaultUnit}
          onChange={set('defaultUnit')}
          dir="ltr"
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
          label={t('tests.description')}
          value={f.description}
          onChange={set('description')}
          className="md:col-span-3"
        />
        <TextAreaField
          label={t('tests.preparation')}
          value={f.preparation}
          onChange={set('preparation')}
          className="md:col-span-3"
        />
        {save.error ? (
          <Alert tone="error" className="md:col-span-3">
            {errorMessage(save.error)}
          </Alert>
        ) : null}
        <div className="flex gap-2 md:col-span-3">
          <Button type="submit" disabled={save.isPending}>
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

const YEAR = 365;
function RangesEditor({ test, onClose }: { test: Test; onClose: () => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [rows, setRows] = useState(
    test.referenceRanges.map((r) => ({
      unit: r.unit,
      sex: r.sex ?? '',
      ageMin: r.ageMinDays !== null ? String(Math.round(r.ageMinDays / YEAR)) : '',
      ageMax: r.ageMaxDays !== null ? String(Math.round(r.ageMaxDays / YEAR)) : '',
      low: r.low !== null ? String(r.low) : '',
      high: r.high !== null ? String(r.high) : '',
      text: r.text ?? '',
    })),
  );
  const save = useMutation({
    mutationFn: () =>
      api(`/admin/tests/${test.id}/reference-ranges`, 'PUT', {
        ranges: rows.map((r) => ({
          unit: r.unit,
          sex: r.sex || null,
          ageMinDays: r.ageMin ? Number(r.ageMin) * YEAR : null,
          ageMaxDays: r.ageMax ? Number(r.ageMax) * YEAR + 364 : null,
          low: r.low ? Number(r.low) : null,
          high: r.high ? Number(r.high) : null,
          text: r.text || null,
        })),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['tests'] });
      onClose();
    },
  });
  const cell = 'min-h-touch w-full min-w-16 rounded-lg border border-line px-2';
  return (
    <Panel title={`${t('tests.ranges')}: ${test.nameAr}`} className="mb-6">
      <div className="-mx-5 overflow-x-auto px-5">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="text-muted">
            <tr>
              {[
                t('tests.defaultUnit'),
                t('tests.sex'),
                t('tests.ageMin'),
                t('tests.ageMax'),
                t('tests.low'),
                t('tests.high'),
                '',
              ].map((h, i) => (
                <th key={i} className="px-1 py-2 text-start font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const upd = (k: keyof typeof r) => (e: { target: { value: string } }) =>
                setRows(rows.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)));
              return (
                <tr key={i}>
                  <td className="p-1">
                    <input
                      aria-label={t('tests.defaultUnit')}
                      dir="ltr"
                      className={cell}
                      value={r.unit}
                      onChange={upd('unit')}
                    />
                  </td>
                  <td className="p-1">
                    <select
                      aria-label={t('tests.sex')}
                      className={cell}
                      value={r.sex}
                      onChange={upd('sex')}
                    >
                      <option value="">{t('tests.anySex')}</option>
                      <option value="MALE">{t('tests.male')}</option>
                      <option value="FEMALE">{t('tests.female')}</option>
                    </select>
                  </td>
                  <td className="p-1">
                    <input
                      aria-label={t('tests.ageMin')}
                      type="number"
                      className={cell}
                      value={r.ageMin}
                      onChange={upd('ageMin')}
                    />
                  </td>
                  <td className="p-1">
                    <input
                      aria-label={t('tests.ageMax')}
                      type="number"
                      className={cell}
                      value={r.ageMax}
                      onChange={upd('ageMax')}
                    />
                  </td>
                  <td className="p-1">
                    <input
                      aria-label={t('tests.low')}
                      type="number"
                      step="any"
                      className={cell}
                      value={r.low}
                      onChange={upd('low')}
                    />
                  </td>
                  <td className="p-1">
                    <input
                      aria-label={t('tests.high')}
                      type="number"
                      step="any"
                      className={cell}
                      value={r.high}
                      onChange={upd('high')}
                    />
                  </td>
                  <td className="p-1">
                    <button
                      type="button"
                      onClick={() => setRows(rows.filter((_, j) => j !== i))}
                      className="min-h-touch px-2 text-blood"
                    >
                      {t('common.delete')}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button
          variant="outline"
          onClick={() =>
            setRows([
              ...rows,
              {
                unit: test.defaultUnit ?? '',
                sex: '',
                ageMin: '',
                ageMax: '',
                low: '',
                high: '',
                text: '',
              },
            ])
          }
        >
          {t('tests.addRange')}
        </Button>
        <Button disabled={save.isPending} onClick={() => save.mutate()}>
          {t('tests.saveRanges')}
        </Button>
        <Button variant="ghost" onClick={onClose}>
          {t('common.cancel')}
        </Button>
      </div>
      {save.error ? (
        <Alert tone="error" className="mt-3">
          {errorMessage(save.error)}
        </Alert>
      ) : null}
    </Panel>
  );
}

function Categories({ categories }: { categories: Category[] }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const add = useMutation({
    mutationFn: () => api('/admin/categories', 'POST', { name, order: categories.length + 1 }),
    onSuccess: () => {
      setName('');
      void qc.invalidateQueries({ queryKey: ['categories'] });
    },
  });
  return (
    <Panel title={t('tests.categories')} className="mt-6">
      <ul className="mb-4 flex flex-wrap gap-2">
        {categories.map((c) => (
          <li key={c.id}>
            <Badge className="text-sm">{c.name}</Badge>
          </li>
        ))}
      </ul>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          add.mutate();
        }}
        className="flex flex-wrap items-end gap-2"
      >
        <TextField
          label={t('tests.categoryName')}
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          minLength={2}
        />
        <Button type="submit" variant="outline">
          {t('tests.addCategory')}
        </Button>
      </form>
      {add.error ? (
        <Alert tone="error" className="mt-3">
          {errorMessage(add.error)}
        </Alert>
      ) : null}
    </Panel>
  );
}
