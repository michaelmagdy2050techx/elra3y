'use client';

import { Badge, Spinner } from '@alraei/ui';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useEffect, useId, useState } from 'react';
import { api } from '@/lib/api-client';
import { fastingLabel, money } from '@/lib/format';
import type { PublicTest } from '@/lib/types';

interface SearchResult {
  tests: PublicTest[];
  packages: { id: string; slug: string; name: string; tagline: string | null; price: number }[];
}

/** البحث عن التحاليل: السعر والتحضير وزرار احجز لكل نتيجة */
export function TestSearch() {
  const t = useTranslations('search');
  const id = useId();
  const [q, setQ] = useState('');
  const [data, setData] = useState<SearchResult | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const query = q.trim();
    if (query.length < 2) {
      setData(null);
      return;
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      setLoading(true);
      api<SearchResult>(`/public/tests?q=${encodeURIComponent(query)}&limit=8`, {
        signal: ctrl.signal,
      })
        .then(setData)
        .catch(() => undefined)
        .finally(() => setLoading(false));
    }, 250);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [q]);

  const empty = data && data.tests.length === 0 && data.packages.length === 0;

  return (
    <div className="rounded-card-lg border border-line bg-white p-4 sm:p-6">
      <label htmlFor={id} className="block text-lg font-bold text-navy">
        {t('label')}
      </label>
      <div className="relative mt-3">
        <svg
          viewBox="0 0 24 24"
          aria-hidden="true"
          className="pointer-events-none absolute start-4 top-1/2 size-5 -translate-y-1/2 text-muted"
        >
          <circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" strokeWidth="2" />
          <path d="m20 20-4-4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
        <input
          id={id}
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t('placeholder')}
          autoComplete="off"
          aria-describedby={`${id}-hint`}
          aria-controls={`${id}-results`}
          className="block min-h-14 w-full rounded-xl border border-line bg-surface ps-12 pe-4 text-base text-navy placeholder:text-muted/70 focus:border-brand focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand/20"
        />
        {loading ? (
          <Spinner className="absolute end-4 top-1/2 -translate-y-1/2 text-brand" />
        ) : null}
      </div>
      <p id={`${id}-hint`} className="mt-2 text-sm text-muted">
        {t('hint')}
      </p>

      <div id={`${id}-results`} aria-live="polite">
        {empty ? (
          <p className="mt-4 rounded-xl bg-surface px-4 py-3 text-sm text-muted">
            {t('noResults')}
          </p>
        ) : null}
        {data && data.tests.length > 0 ? (
          <ul className="mt-4 divide-y divide-line">
            {data.tests.map((test) => (
              <li key={test.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                <div className="min-w-0 flex-1">
                  <Link
                    href={`/tests/${test.slug}`}
                    className="font-medium text-navy hover:text-brand"
                  >
                    {test.nameAr}
                  </Link>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-bold text-navy">{money(test.price)}</span>
                    <Badge tone={test.fastingHours > 0 ? 'warning' : 'neutral'}>
                      {fastingLabel(test.fastingHours)}
                    </Badge>
                  </div>
                </div>
                <Link
                  href={`/book?test=${test.id}`}
                  className="inline-flex min-h-touch items-center rounded-xl bg-brand px-5 text-sm font-medium text-white hover:bg-brand/90"
                  aria-label={`${t('book')} ${test.nameAr}`}
                >
                  {t('book')}
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
        {data && data.packages.length > 0 ? (
          <div className="mt-3 border-t border-line pt-3">
            <p className="text-sm text-muted">{t('packages')}</p>
            <ul className="mt-2 flex flex-wrap gap-2">
              {data.packages.map((p) => (
                <li key={p.id}>
                  <Link
                    href={`/packages/${p.slug}`}
                    className="inline-flex min-h-touch items-center gap-2 rounded-xl border border-line px-4 text-sm text-navy hover:border-brand"
                  >
                    {p.name}
                    <span className="font-bold">{money(p.price)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </div>
  );
}
