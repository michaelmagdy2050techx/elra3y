import { Badge } from '@alraei/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { fastingLabel, money, siteUrl, turnaroundLabel } from '@/lib/format';
import { publicGetOrNull } from '@/lib/server-api';
import type { PublicPackage } from '@/lib/types';

type Props = { params: Promise<{ slug: string }> };
const load = (slug: string) =>
  publicGetOrNull<PublicPackage>(`/packages/${encodeURIComponent(decodeURIComponent(slug))}`);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const pkg = await load((await params).slug);
  if (!pkg) return {};
  const title = `${pkg.name}: ${pkg.tests.length} تحليل بسعر ${money(pkg.price)}`;
  const description = `${pkg.tagline ?? ''} الباقة فيها: ${pkg.tests.map((x) => x.nameAr).join('، ')}.`;
  return {
    title,
    description,
    alternates: { canonical: `/packages/${pkg.slug}` },
    openGraph: { title, description },
  };
}

export default async function PackagePage({ params }: Props) {
  const pkg = await load((await params).slug);
  if (!pkg) notFound();
  const t = await getTranslations('package');
  const th = await getTranslations('home');
  const tt = await getTranslations('test');
  const preparations = [
    ...new Set(
      pkg.tests
        .map((x) => x.preparation)
        .filter((p): p is string => !!p && !p.startsWith('مش محتاج')),
    ),
  ];

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: pkg.name,
    description: pkg.description ?? pkg.tagline ?? undefined,
    url: `${siteUrl()}/packages/${pkg.slug}`,
    offers: {
      '@type': 'Offer',
      price: (pkg.price / 100).toFixed(2),
      priceCurrency: 'EGP',
      availability: 'https://schema.org/InStock',
    },
  };

  return (
    <article className="mx-auto max-w-3xl px-4 py-10">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
      />
      <Link href="/#packages" className="text-sm text-muted hover:text-navy">
        {th('packagesTitle')}
      </Link>
      <h1 className="mt-4 text-3xl leading-snug font-bold text-navy">{pkg.name}</h1>
      {pkg.tagline ? <p className="mt-2 text-lg text-muted">{pkg.tagline}</p> : null}
      {pkg.description ? (
        <p className="mt-6 text-lg leading-loose text-navy">{pkg.description}</p>
      ) : null}

      <div className="mt-8 flex flex-wrap items-end gap-x-6 gap-y-3">
        <p className="text-3xl font-bold text-navy">{money(pkg.price)}</p>
        {pkg.savings > 0 ? (
          <p className="text-muted">
            {t('separately', { amount: money(pkg.testsTotal) })}{' '}
            <Badge tone="success">{th('packageSavings', { amount: money(pkg.savings) })}</Badge>
          </p>
        ) : null}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Badge tone={pkg.fastingHours > 0 ? 'warning' : 'neutral'}>
          {fastingLabel(pkg.fastingHours)}
        </Badge>
        <Badge tone="neutral">{turnaroundLabel(pkg.turnaroundHours)}</Badge>
      </div>

      <section className="mt-10">
        <h2 className="text-lg font-bold text-navy">{t('includes')}</h2>
        <ul className="mt-4 divide-y divide-line rounded-card border border-line">
          {pkg.tests.map((x) => (
            <li key={x.id}>
              <Link
                href={`/tests/${x.slug}`}
                className="flex min-h-touch items-center justify-between gap-4 px-4 py-3 text-navy hover:bg-surface"
              >
                {x.nameAr}
                {x.fastingHours > 0 ? (
                  <Badge tone="warning">{fastingLabel(x.fastingHours)}</Badge>
                ) : null}
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {preparations.length > 0 ? (
        <section className="mt-8">
          <h2 className="text-lg font-bold text-navy">{tt('preparation')}</h2>
          <ul className="mt-3 list-disc space-y-1.5 ps-5 leading-relaxed text-navy">
            {preparations.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </section>
      ) : null}

      <Link
        href={`/book?package=${pkg.id}`}
        className="mt-10 flex min-h-12 items-center justify-center rounded-xl bg-brand px-6 text-lg font-medium text-white hover:bg-brand/90 sm:inline-flex"
      >
        {t('book')}
      </Link>
    </article>
  );
}
