'use client';

import { normalizeArabic } from '@alraei/shared';
import { Badge, cn } from '@alraei/ui';
import { useTranslations } from 'next-intl';
import { useId, useMemo, useState } from 'react';
import { fastingLabel, money } from '@/lib/format';
import type { CatalogPackage, CatalogTest, SelectedItem } from './types';

interface Props {
  tests: CatalogTest[];
  packages: CatalogPackage[];
  selected: Map<string, SelectedItem>;
  onToggle: (item: SelectedItem) => void;
}

const keyOf = (type: string, id: string) => `${type}:${id}`;

export function ItemPicker({ tests, packages, selected, onToggle }: Props) {
  const t = useTranslations('booking');
  const id = useId();
  const [q, setQ] = useState('');
  const [showAll, setShowAll] = useState(false);

  const visibleTests = useMemo(() => {
    const needle = normalizeArabic(q);
    const filtered = needle
      ? tests.filter((x) =>
          [x.nameAr, x.nameEn, x.code].some((f) => normalizeArabic(f).includes(needle)),
        )
      : tests;
    // التحاليل المختارة تفضل ظاهرة فوق
    const sorted = [...filtered].sort(
      (a, b) =>
        Number(selected.has(keyOf('test', b.id))) - Number(selected.has(keyOf('test', a.id))),
    );
    return needle || showAll ? sorted : sorted.slice(0, 8);
  }, [q, tests, showAll, selected]);

  const visiblePackages = useMemo(() => {
    const needle = normalizeArabic(q);
    return needle ? packages.filter((p) => normalizeArabic(p.name).includes(needle)) : packages;
  }, [q, packages]);

  return (
    <div className="space-y-5">
      <div>
        <label htmlFor={id} className="sr-only">
          {t('searchLabel')}
        </label>
        <input
          id={id}
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t('searchPlaceholder')}
          className="block min-h-touch w-full rounded-xl border border-line bg-surface px-4 text-base focus:border-brand focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand/20"
        />
      </div>

      {visiblePackages.length > 0 ? (
        <fieldset>
          <legend className="mb-2 text-sm font-medium text-muted">{t('packages')}</legend>
          <ul className="grid gap-2 sm:grid-cols-2">
            {visiblePackages.map((p) => {
              const on = selected.has(keyOf('package', p.id));
              return (
                <li key={p.id}>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() =>
                      onToggle({ type: 'package', id: p.id, name: p.name, price: p.price })
                    }
                    className={cn(
                      'flex min-h-16 w-full items-center justify-between gap-3 rounded-xl border px-4 py-3 text-start transition-colors',
                      on ? 'border-brand bg-brand/5' : 'border-line hover:border-navy/40',
                    )}
                  >
                    <span>
                      <span className="block font-medium text-navy">{p.name}</span>
                      <span className="block text-xs text-muted">{p.tests.length} تحليل</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      <span className="font-bold text-navy">{money(p.price)}</span>
                      <CheckMark on={on} />
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </fieldset>
      ) : null}

      <fieldset>
        <legend className="mb-2 text-sm font-medium text-muted">{t('tests')}</legend>
        <ul className="divide-y divide-line rounded-xl border border-line">
          {visibleTests.map((x) => {
            const on = selected.has(keyOf('test', x.id));
            return (
              <li key={x.id}>
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() =>
                    onToggle({ type: 'test', id: x.id, name: x.nameAr, price: x.price })
                  }
                  className={cn(
                    'flex min-h-14 w-full items-center justify-between gap-3 px-4 py-2.5 text-start transition-colors',
                    on ? 'bg-brand/5' : 'hover:bg-surface',
                  )}
                >
                  <span className="min-w-0">
                    <span className="block text-navy">{x.nameAr}</span>
                    {x.fastingHours > 0 ? (
                      <Badge tone="warning" className="mt-1">
                        {fastingLabel(x.fastingHours)}
                      </Badge>
                    ) : null}
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    <span className="font-medium text-navy">{money(x.price)}</span>
                    <CheckMark on={on} />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        {!q && !showAll && tests.length > 8 ? (
          <button
            type="button"
            onClick={() => setShowAll(true)}
            className="mt-2 min-h-touch px-1 text-sm font-medium text-brand"
          >
            {t('showAll')} ({tests.length})
          </button>
        ) : null}
      </fieldset>
    </div>
  );
}

function CheckMark({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex size-6 items-center justify-center rounded-full border-2',
        on ? 'border-brand bg-brand text-white' : 'border-line',
      )}
    >
      {on ? (
        <svg viewBox="0 0 16 16" className="size-3.5">
          <path
            d="m3 8 3.5 3.5L13 5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      ) : null}
    </span>
  );
}
