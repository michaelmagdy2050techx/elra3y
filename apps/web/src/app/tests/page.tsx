import { Badge } from '@alraei/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { fastingLabel, money } from '@/lib/format';
import { publicGet } from '@/lib/server-api';
import type { PublicTest } from '@/lib/types';

export const revalidate = 300;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('test');
  return {
    title: t('allTestsTitle'),
    description: t('allTestsText'),
    alternates: { canonical: '/tests' },
  };
}

export default async function TestsIndex() {
  const t = await getTranslations('test');
  const { tests } = await publicGet<{ tests: PublicTest[] }>('/tests?limit=50', { tests: [] });
  const groups = new Map<string, PublicTest[]>();
  for (const x of tests) {
    const key = x.category?.name ?? 'تحاليل تانية';
    groups.set(key, [...(groups.get(key) ?? []), x]);
  }
  return (
    <div className="mx-auto max-w-4xl px-4 py-10">
      <h1 className="text-3xl font-bold text-navy">{t('allTestsTitle')}</h1>
      <p className="mt-2 text-muted">{t('allTestsText')}</p>
      {[...groups.entries()].map(([name, items]) => (
        <section key={name} className="mt-10">
          <h2 className="text-lg font-bold text-navy">{name}</h2>
          <ul className="mt-3 divide-y divide-line rounded-card border border-line">
            {items.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                <Link
                  href={`/tests/${x.slug}`}
                  className="min-w-0 flex-1 font-medium text-navy hover:text-brand"
                >
                  {x.nameAr}
                </Link>
                <Badge tone={x.fastingHours > 0 ? 'warning' : 'neutral'}>
                  {fastingLabel(x.fastingHours)}
                </Badge>
                <span className="w-24 text-end font-bold text-navy">{money(x.price)}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
