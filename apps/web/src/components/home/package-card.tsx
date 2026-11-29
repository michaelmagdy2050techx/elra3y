import { Badge, Card } from '@alraei/ui';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { fastingLabel, money } from '@/lib/format';
import type { PublicPackage } from '@/lib/types';

export async function PackageCard({ pkg }: { pkg: PublicPackage }) {
  const t = await getTranslations('home');
  return (
    <Card className="flex h-full flex-col gap-4 rounded-card-lg">
      <div className="space-y-1.5">
        <h3 className="text-lg font-bold text-navy">
          <Link href={`/packages/${pkg.slug}`} className="hover:text-brand">
            {pkg.name}
          </Link>
        </h3>
        {pkg.tagline ? <p className="text-sm leading-relaxed text-muted">{pkg.tagline}</p> : null}
      </div>
      <ul className="flex flex-wrap gap-1.5">
        {pkg.tests.slice(0, 6).map((test) => (
          <li key={test.id} className="rounded-lg bg-surface px-2 py-1 text-xs text-navy">
            {test.nameAr}
          </li>
        ))}
        {pkg.tests.length > 6 ? (
          <li className="rounded-lg px-2 py-1 text-xs text-muted">+{pkg.tests.length - 6}</li>
        ) : null}
      </ul>
      <div className="mt-auto space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="text-2xl font-bold text-navy">{money(pkg.price)}</p>
            <p className="text-xs text-muted">{t('packageTests', { count: pkg.tests.length })}</p>
          </div>
          <div className="flex flex-col items-end gap-1">
            {pkg.savings > 0 ? (
              <Badge tone="success">{t('packageSavings', { amount: money(pkg.savings) })}</Badge>
            ) : null}
            <Badge tone={pkg.fastingHours > 0 ? 'warning' : 'neutral'}>
              {fastingLabel(pkg.fastingHours)}
            </Badge>
          </div>
        </div>
        <Link
          href={`/book?package=${pkg.id}`}
          className="flex min-h-touch items-center justify-center rounded-xl bg-navy px-4 text-sm font-medium text-white hover:bg-navy/90"
        >
          {t('bookPackage')}
        </Link>
      </div>
    </Card>
  );
}
