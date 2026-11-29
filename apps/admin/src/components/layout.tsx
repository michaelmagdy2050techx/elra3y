import { cn, Logo, Spinner } from '@alraei/ui';
import { Link, Navigate, Outlet, useRouterState } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth, useLogout, type Role } from '../lib/auth';

const NAV: { to: string; key: string; roles: Role[] }[] = [
  { to: '/', key: 'dashboard', roles: ['RECEPTIONIST', 'CHEMIST', 'BRANCH_MANAGER', 'ADMIN'] },
  {
    to: '/bookings',
    key: 'bookings',
    roles: ['RECEPTIONIST', 'CHEMIST', 'BRANCH_MANAGER', 'ADMIN'],
  },
  {
    to: '/patients',
    key: 'patients',
    roles: ['RECEPTIONIST', 'CHEMIST', 'BRANCH_MANAGER', 'ADMIN'],
  },
  { to: '/visits', key: 'visits', roles: ['HOME_TECHNICIAN'] },
  { to: '/tests', key: 'tests', roles: ['RECEPTIONIST', 'CHEMIST', 'BRANCH_MANAGER', 'ADMIN'] },
  { to: '/packages', key: 'packages', roles: ['ADMIN'] },
  { to: '/branches', key: 'branches', roles: ['BRANCH_MANAGER', 'ADMIN'] },
  { to: '/staff', key: 'staff', roles: ['ADMIN'] },
  { to: '/testimonials', key: 'testimonials', roles: ['ADMIN'] },
  { to: '/data-requests', key: 'dataRequests', roles: ['ADMIN'] },
  { to: '/settings', key: 'settings', roles: ['ADMIN'] },
];

export function AppLayout() {
  const { t } = useTranslation();
  const { me, loading } = useAuth();
  const logout = useLogout();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const [open, setOpen] = useState(false);

  if (loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <Spinner className="size-8 text-brand" />
      </div>
    );
  }
  if (!me) return <Navigate to="/login" />;
  if (me.role === 'HOME_TECHNICIAN' && path !== '/visits') return <Navigate to="/visits" />;

  const items = NAV.filter((n) => n.roles.includes(me.role));
  const isActive = (to: string) => (to === '/' ? path === '/' : path.startsWith(to));

  const nav = (
    <nav aria-label={t('nav.menu')} className="space-y-1">
      {items.map((n) => (
        <Link
          key={n.to}
          to={n.to}
          onClick={() => setOpen(false)}
          className={cn(
            'flex min-h-touch items-center rounded-xl px-3 text-sm font-medium transition-colors',
            isActive(n.to) ? 'bg-navy text-white' : 'text-muted hover:bg-surface hover:text-navy',
          )}
        >
          {t(`nav.${n.key}`)}
        </Link>
      ))}
    </nav>
  );

  return (
    <div className="min-h-dvh bg-surface lg:grid lg:grid-cols-[248px_1fr]">
      <aside className="hidden border-e border-line bg-white p-4 lg:flex lg:min-h-dvh lg:flex-col lg:gap-6">
        <Logo compact />
        {nav}
        <div className="mt-auto space-y-2 border-t border-line pt-4 text-sm">
          <p className="font-medium text-navy">{me.fullName}</p>
          <p className="text-muted">{t(`roles.${me.role}`)}</p>
          <button type="button" onClick={logout} className="min-h-touch text-blood">
            {t('nav.logout')}
          </button>
        </div>
      </aside>

      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-white px-4 lg:hidden">
        <Logo compact />
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className="flex size-11 items-center justify-center rounded-xl border border-line"
        >
          <span className="sr-only">{t('nav.menu')}</span>
          <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true">
            <path
              d="M4 7h16M4 12h16M4 17h16"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
        </button>
      </header>
      {open ? (
        <div className="border-b border-line bg-white p-4 lg:hidden">
          {nav}
          <button
            type="button"
            onClick={logout}
            className="mt-3 min-h-touch px-3 text-sm text-blood"
          >
            {t('nav.logout')}
          </button>
        </div>
      ) : null}

      <main id="main" className="min-w-0 p-4 lg:p-8">
        <Outlet />
      </main>
    </div>
  );
}

export function PageHeader({ title, actions }: { title: string; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-bold text-navy">{title}</h1>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function Panel({
  title,
  actions,
  children,
  className,
}: {
  title?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn('rounded-card border border-line bg-white', className)}>
      {title ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3">
          <h2 className="font-bold text-navy">{title}</h2>
          {actions}
        </div>
      ) : null}
      <div className="p-5">{children}</div>
    </section>
  );
}

/** جدول بسيط بنفس الشكل في كل الصفحات (بيعمل scroll أفقي على الموبايل) */
export function SimpleTable({
  head,
  children,
  empty,
}: {
  head: React.ReactNode[];
  children: React.ReactNode;
  empty?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <div className="-mx-5 overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm">
        <thead className="text-muted">
          <tr className="border-b border-line">
            {head.map((h, i) => (
              <th key={i} scope="col" className="px-5 py-2.5 text-start font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {empty ? (
            <tr>
              <td colSpan={head.length} className="px-5 py-6 text-center text-muted">
                {t('common.empty')}
              </td>
            </tr>
          ) : (
            children
          )}
        </tbody>
      </table>
    </div>
  );
}
