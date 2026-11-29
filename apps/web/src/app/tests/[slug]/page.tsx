import { Badge } from '@alraei/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { fastingLabel, money, siteUrl, turnaroundLabel } from '@/lib/format';
import { publicGetOrNull } from '@/lib/server-api';
import type { PublicTest } from '@/lib/types';

type TestPage = PublicTest & { packages: { slug: string; name: string; price: number }[] };
type Props = { params: Promise<{ slug: string }> };

const load = (slug: string) =>
  publicGetOrNull<TestPage>(`/tests/${encodeURIComponent(decodeURIComponent(slug))}`);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const test = await load((await params).slug);
  if (!test) return {};
  const title = `${test.nameAr} (${test.nameEn}): السعر والتحضير`;
  const description = `${test.description ?? test.nameAr} السعر ${money(test.price)}، ${fastingLabel(test.fastingHours)}، ${turnaroundLabel(test.turnaroundHours)}. احجز أونلاين أو اطلب سحب من البيت.`;
  return {
    title,
    description,
    alternates: { canonical: `/tests/${test.slug}` },
    openGraph: { title, description, url: `/tests/${test.slug}` },
  };
}

export default async function TestPage({ params }: Props) {
  const test = await load((await params).slug);
  if (!test) notFound();
  const t = await getTranslations('test');

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'MedicalTest',
    name: test.nameAr,
    alternateName: test.nameEn,
    description: test.description ?? undefined,
    url: `${siteUrl()}/tests/${test.slug}`,
    offers: {
      '@type': 'Offer',
      price: (test.price / 100).toFixed(2),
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
      <nav aria-label="مسار الصفحة" className="text-sm text-muted">
        <Link href="/tests" className="hover:text-navy">
          {t('allTests')}
        </Link>
        {test.category ? <span> / {test.category.name}</span> : null}
      </nav>
      <h1 className="mt-4 text-3xl leading-snug font-bold text-navy">{test.nameAr}</h1>
      <p dir="ltr" className="mt-1 text-end text-muted">
        {test.nameEn}
      </p>
      {test.description ? (
        <p className="mt-6 text-lg leading-loose text-navy">{test.description}</p>
      ) : null}

      <dl className="mt-8 grid gap-px overflow-hidden rounded-card border border-line bg-line sm:grid-cols-3">
        <div className="bg-white p-5">
          <dt className="text-sm text-muted">{t('price')}</dt>
          <dd className="mt-1 text-2xl font-bold text-navy">{money(test.price)}</dd>
        </div>
        <div className="bg-white p-5">
          <dt className="text-sm text-muted">{t('preparation')}</dt>
          <dd className="mt-1 font-medium text-navy">{fastingLabel(test.fastingHours)}</dd>
        </div>
        <div className="bg-white p-5">
          <dt className="text-sm text-muted">{t('turnaround')}</dt>
          <dd className="mt-1 font-medium text-navy">{turnaroundLabel(test.turnaroundHours)}</dd>
        </div>
      </dl>
      {test.preparation ? (
        <p className="mt-4 rounded-xl bg-surface px-4 py-3 leading-relaxed text-navy">
          {test.preparation}
        </p>
      ) : null}

      <Link
        href={`/book?test=${test.id}`}
        className="mt-8 flex min-h-12 items-center justify-center rounded-xl bg-brand px-6 text-lg font-medium text-white hover:bg-brand/90 sm:inline-flex"
      >
        {t('book')}
      </Link>

      {test.packages.length > 0 ? (
        <section className="mt-12">
          <h2 className="text-lg font-bold text-navy">{t('inPackages')}</h2>
          <ul className="mt-4 flex flex-wrap gap-2">
            {test.packages.map((p) => (
              <li key={p.slug}>
                <Link
                  href={`/packages/${p.slug}`}
                  className="inline-flex min-h-touch items-center gap-2 rounded-xl border border-line px-4 text-navy hover:border-brand"
                >
                  {p.name}
                  <Badge tone="neutral">{money(p.price)}</Badge>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </article>
  );
}
