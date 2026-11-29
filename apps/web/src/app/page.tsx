import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { PackageCard } from '@/components/home/package-card';
import { TestSearch } from '@/components/home/test-search';
import { TrackBooking } from '@/components/home/track-booking';
import { money } from '@/lib/format';
import { publicGet } from '@/lib/server-api';
import type { HomeZone, PublicPackage, Testimonial } from '@/lib/types';

export const revalidate = 300;

const featureIcons: Record<string, string> = {
  whatsapp: 'M4 20l1.3-3.9A8 8 0 1 1 8 18.7L4 20Z',
  home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z',
  family:
    'M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm8 0a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM3 20a5 5 0 0 1 10 0M11 20a5 5 0 0 1 10 0',
  prices: 'M4 12l8-8h8v8l-8 8-8-8Zm11-4h.01',
};

export default async function HomePage() {
  const t = await getTranslations('home');
  const [packages, zones, testimonials] = await Promise.all([
    publicGet<PublicPackage[]>('/packages', []),
    publicGet<HomeZone[]>('/home-zones', []),
    publicGet<Testimonial[]>('/testimonials', []),
  ]);
  const features = ['whatsapp', 'home', 'family', 'prices'] as const;

  return (
    <>
      {/* -------------------------------------------------- الواجهة */}
      <section className="bg-surface">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 pt-10 pb-12 lg:grid-cols-[1.1fr_1fr] lg:items-start lg:gap-12 lg:pt-16">
          <div className="space-y-6 lg:pt-6">
            <h1 className="text-[1.75rem] leading-[1.45] font-bold text-navy sm:text-4xl sm:leading-[1.4] lg:text-[2.75rem]">
              {t('heroTitle')}
            </h1>
            <p className="max-w-xl text-base leading-loose text-muted sm:text-lg">
              {t('heroText')}
            </p>
            <div className="flex flex-wrap gap-3">
              <Link
                href="/book"
                className="inline-flex min-h-12 items-center rounded-xl bg-brand px-6 text-lg font-medium text-white hover:bg-brand/90"
              >
                {t('bookNow')}
              </Link>
              <Link
                href="#packages"
                className="inline-flex min-h-12 items-center rounded-xl border border-line bg-white px-6 text-lg font-medium text-navy hover:border-navy"
              >
                {t('seePackages')}
              </Link>
            </div>
          </div>
          <div className="space-y-4">
            <TestSearch />
            <TrackBooking />
          </div>
        </div>
      </section>

      {/* -------------------------------------------------- المزايا */}
      <section aria-labelledby="features-title" className="mx-auto max-w-6xl px-4 py-16">
        <h2 id="features-title" className="text-2xl font-bold text-navy">
          {t('featuresTitle')}
        </h2>
        <ul className="mt-8 grid gap-x-8 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
          {features.map((key) => (
            <li key={key} className="space-y-3">
              <span className="flex size-11 items-center justify-center rounded-xl bg-brand/10 text-brand">
                <svg viewBox="0 0 24 24" className="size-6" aria-hidden="true">
                  <path
                    d={featureIcons[key]}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                </svg>
              </span>
              <h3 className="font-bold text-navy">{t(`features.${key}.title`)}</h3>
              <p className="text-sm leading-relaxed text-muted">{t(`features.${key}.text`)}</p>
            </li>
          ))}
        </ul>
      </section>

      {/* -------------------------------------------------- الباقات */}
      <section
        id="packages"
        aria-labelledby="packages-title"
        className="scroll-mt-20 bg-surface py-16"
      >
        <div className="mx-auto max-w-6xl px-4">
          <div className="max-w-2xl space-y-2">
            <h2 id="packages-title" className="text-2xl font-bold text-navy">
              {t('packagesTitle')}
            </h2>
            <p className="leading-relaxed text-muted">{t('packagesText')}</p>
          </div>
          <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {packages.map((p) => (
              <li key={p.id}>
                <PackageCard pkg={p} />
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* -------------------------------------------------- إزاي بتشتغل */}
      <section
        id="how"
        aria-labelledby="how-title"
        className="mx-auto max-w-6xl scroll-mt-20 px-4 py-16"
      >
        <h2 id="how-title" className="text-2xl font-bold text-navy">
          {t('howTitle')}
        </h2>
        <ol className="mt-8 grid gap-8 md:grid-cols-3">
          {(['step1', 'step2', 'step3'] as const).map((step, i) => (
            <li key={step} className="flex gap-4">
              <span
                aria-hidden="true"
                className="flex size-11 shrink-0 items-center justify-center rounded-full bg-navy text-lg font-bold text-white"
              >
                {i + 1}
              </span>
              <div className="space-y-1.5">
                <h3 className="font-bold text-navy">{t(`how.${step}.title`)}</h3>
                <p className="text-sm leading-relaxed text-muted">{t(`how.${step}.text`)}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      {/* -------------------------------------------------- السحب من البيت */}
      <section id="home-visit" aria-labelledby="home-visit-title" className="scroll-mt-20 px-4">
        <div className="mx-auto grid max-w-6xl gap-8 rounded-card-lg bg-navy p-6 text-white sm:p-10 lg:grid-cols-2">
          <div className="space-y-4">
            <h2 id="home-visit-title" className="text-2xl font-bold">
              {t('homeVisitTitle')}
            </h2>
            <p className="leading-loose text-white/80">{t('homeVisitText')}</p>
            <Link
              href="/book?location=home"
              className="inline-flex min-h-12 items-center rounded-xl bg-brand px-6 font-medium text-white hover:bg-brand/90"
            >
              {t('homeVisitCta')}
            </Link>
          </div>
          {zones.length > 0 ? (
            <div>
              <h3 className="text-sm text-white/70">{t('homeVisitZones')}</h3>
              <ul className="mt-3 divide-y divide-white/10">
                {zones.map((z) => (
                  <li key={z.id} className="flex items-center justify-between gap-4 py-3">
                    <span className="font-medium">{z.name}</span>
                    <span className="text-sm text-white/80">
                      {t('homeVisitFee', { amount: money(z.visitFee) })}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </section>

      {/* -------------------------------------------------- التقييمات */}
      {testimonials.length > 0 ? (
        <section aria-labelledby="testimonials-title" className="mx-auto max-w-6xl px-4 pt-16">
          <h2 id="testimonials-title" className="text-2xl font-bold text-navy">
            {t('testimonialsTitle')}
          </h2>
          <ul className="mt-8 grid gap-6 md:grid-cols-3">
            {testimonials.map((x) => (
              <li key={x.id}>
                <figure className="space-y-3 border-s-4 border-brand ps-4">
                  <p aria-label={t('ratingLabel', { rating: x.rating })} className="text-brand">
                    {'★'.repeat(x.rating)}
                    <span className="text-line">{'★'.repeat(5 - x.rating)}</span>
                  </p>
                  <blockquote className="leading-relaxed text-navy">{x.body}</blockquote>
                  <figcaption className="text-sm text-muted">{x.displayName}</figcaption>
                </figure>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
