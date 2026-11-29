import { Alert, Badge, Button, SelectField, Spinner, TextField, cn } from '@alraei/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PageHeader, Panel, SimpleTable } from '../components/layout';
import { api, errorMessage } from '../lib/api';
import type { Role } from '../lib/auth';
import { dateTime } from '../lib/format';
import { useBranches } from '../lib/use-branches';

interface Staff {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  role: Role;
  isActive: boolean;
  lastLoginAt: string | null;
  branches: { branch: { id: string; name: string } }[];
}
const ROLES: Role[] = ['RECEPTIONIST', 'HOME_TECHNICIAN', 'CHEMIST', 'BRANCH_MANAGER', 'ADMIN'];

export function StaffPage() {
  const { t } = useTranslation();
  const q = useQuery({ queryKey: ['staff'], queryFn: () => api<Staff[]>('/admin/staff') });
  const [editing, setEditing] = useState<Staff | 'new' | null>(null);
  return (
    <>
      <PageHeader
        title={t('staff.title')}
        actions={<Button onClick={() => setEditing('new')}>{t('staff.add')}</Button>}
      />
      {editing ? (
        <StaffForm staff={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />
      ) : null}
      <Panel>
        {!q.data ? (
          <Spinner className="text-brand" />
        ) : (
          <SimpleTable
            head={[t('staff.name'), t('staff.role'), t('staff.branches'), t('staff.lastLogin'), '']}
          >
            {q.data.map((s) => (
              <tr key={s.id} className={s.isActive ? '' : 'opacity-50'}>
                <td className="px-5 py-3">
                  <span className="font-medium text-navy">{s.fullName}</span>
                  <span dir="ltr" className="block text-end text-xs text-muted sm:text-start">
                    {s.email}
                  </span>
                </td>
                <td className="px-5 py-3">
                  {t(`roles.${s.role}`)}{' '}
                  {!s.isActive ? <Badge>{t('common.inactive')}</Badge> : null}
                </td>
                <td className="px-5 py-3 text-muted">
                  {s.branches.map((b) => b.branch.name).join('، ') || '—'}
                </td>
                <td className="px-5 py-3 text-muted">
                  {s.lastLoginAt ? dateTime(s.lastLoginAt) : '—'}
                </td>
                <td className="px-5 py-3">
                  <button
                    type="button"
                    className="min-h-touch text-brand"
                    onClick={() => setEditing(s)}
                  >
                    {t('common.edit')}
                  </button>
                </td>
              </tr>
            ))}
          </SimpleTable>
        )}
      </Panel>
    </>
  );
}

function StaffForm({ staff, onClose }: { staff: Staff | null; onClose: () => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const branches = useBranches();
  const [f, setF] = useState({
    fullName: staff?.fullName ?? '',
    email: staff?.email ?? '',
    phone: staff?.phone ?? '',
    role: staff?.role ?? ('RECEPTIONIST' as Role),
    password: '',
    isActive: staff?.isActive ?? true,
  });
  const [ids, setIds] = useState<Set<string>>(
    new Set(staff?.branches.map((b) => b.branch.id) ?? []),
  );
  const save = useMutation({
    mutationFn: () =>
      staff
        ? api(`/admin/staff/${staff.id}`, 'PATCH', {
            fullName: f.fullName,
            phone: f.phone || null,
            role: f.role,
            isActive: f.isActive,
            branchIds: [...ids],
            ...(f.password ? { password: f.password } : {}),
          })
        : api('/admin/staff', 'POST', {
            fullName: f.fullName,
            email: f.email,
            phone: f.phone || null,
            role: f.role,
            branchIds: [...ids],
            password: f.password,
          }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['staff'] });
      onClose();
    },
  });
  return (
    <Panel title={staff?.fullName ?? t('staff.add')} className="mb-6">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
        className="grid gap-4 md:grid-cols-3"
      >
        <TextField
          label={t('staff.name')}
          value={f.fullName}
          onChange={(e) => setF({ ...f, fullName: e.target.value })}
          required
        />
        <TextField
          label={t('staff.email')}
          type="email"
          dir="ltr"
          value={f.email}
          disabled={!!staff}
          onChange={(e) => setF({ ...f, email: e.target.value })}
          required
        />
        <TextField
          label={t('staff.phone')}
          type="tel"
          dir="ltr"
          value={f.phone}
          onChange={(e) => setF({ ...f, phone: e.target.value })}
        />
        <SelectField
          label={t('staff.role')}
          value={f.role}
          onChange={(e) => setF({ ...f, role: e.target.value as Role })}
        >
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {t(`roles.${r}`)}
            </option>
          ))}
        </SelectField>
        <TextField
          label={staff ? t('staff.newPassword') : t('staff.password')}
          type="password"
          autoComplete="new-password"
          dir="ltr"
          value={f.password}
          onChange={(e) => setF({ ...f, password: e.target.value })}
          required={!staff}
          minLength={10}
        />
        {staff ? (
          <SelectField
            label={t('common.active')}
            value={f.isActive ? '1' : '0'}
            onChange={(e) => setF({ ...f, isActive: e.target.value === '1' })}
          >
            <option value="1">{t('common.active')}</option>
            <option value="0">{t('common.inactive')}</option>
          </SelectField>
        ) : null}
        <fieldset className="md:col-span-3">
          <legend className="mb-2 text-sm font-medium text-navy">{t('staff.branches')}</legend>
          <div className="flex flex-wrap gap-2">
            {(branches.data ?? []).map((b) => (
              <button
                key={b.id}
                type="button"
                aria-pressed={ids.has(b.id)}
                onClick={() => {
                  const n = new Set(ids);
                  if (n.has(b.id)) n.delete(b.id);
                  else n.add(b.id);
                  setIds(n);
                }}
                className={cn(
                  'min-h-touch rounded-xl border px-3 text-sm',
                  ids.has(b.id) ? 'border-brand bg-brand/10 text-brand' : 'border-line',
                )}
              >
                {b.name}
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
