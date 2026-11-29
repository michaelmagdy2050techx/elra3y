'use client';

import { cn } from '@alraei/ui';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

export interface TrendSeries {
  testId: string;
  code: string;
  nameAr: string;
  unit: string;
  refLow: number | null;
  refHigh: number | null;
  points: {
    at: string;
    value: number;
    flag: string | null;
    refLow: number | null;
    refHigh: number | null;
  }[];
}

const shortDate = (iso: string) =>
  new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
    timeZone: 'Africa/Cairo',
    day: 'numeric',
    month: 'short',
  }).format(new Date(iso));
const fullDate = (iso: string) =>
  new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
    timeZone: 'Africa/Cairo',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(iso));

/** رسم لكل تحليل رقمي عبر الزيارات، ومنطقة المعدل الطبيعي مظللة. كل وحدة ليها رسم لوحدها. */
export function TrendsChart({ series, disclaimer }: { series: TrendSeries[]; disclaimer: string }) {
  const t = useTranslations('account');
  const [key, setKey] = useState(() => (series[0] ? `${series[0].testId}|${series[0].unit}` : ''));
  const current = series.find((s) => `${s.testId}|${s.unit}` === key) ?? series[0];
  if (!current) return <p className="text-sm text-muted">{t('trendsEmpty')}</p>;

  // تمييز التحليل اللي اتعمل بأكتر من وحدة
  const units = new Map<string, number>();
  for (const s of series) units.set(s.testId, (units.get(s.testId) ?? 0) + 1);

  const values = current.points.map((p) => p.value);
  const lo = Math.min(...values, current.refLow ?? Infinity);
  const hi = Math.max(...values, current.refHigh ?? -Infinity);
  // حدود المحور بأرقام مقربة (مش 8.37 و 7.43)
  const span = hi - lo || Math.abs(hi) || 1;
  const step = span > 50 ? 10 : span > 10 ? 5 : span > 2 ? 1 : 0.5;
  const domain: [number, number] = [
    Math.max(0, Math.floor((lo - span * 0.1) / step) * step),
    Math.ceil((hi + span * 0.1) / step) * step,
  ];
  const data = current.points.map((p) => ({ ...p, label: shortDate(p.at) }));

  const rangeText =
    current.refLow !== null && current.refHigh !== null
      ? t('normalRange', { low: current.refLow, high: current.refHigh })
      : current.refLow !== null
        ? t('normalAbove', { low: current.refLow })
        : current.refHigh !== null
          ? t('normalBelow', { high: current.refHigh })
          : null;

  return (
    <div className="space-y-4">
      <div role="radiogroup" aria-label={t('trends')} className="-mx-1 flex flex-wrap gap-2">
        {series.map((s) => {
          const k = `${s.testId}|${s.unit}`;
          const on = k === `${current.testId}|${current.unit}`;
          return (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setKey(k)}
              className={cn(
                'min-h-touch rounded-xl border px-3 text-sm transition-colors',
                on
                  ? 'border-brand bg-brand text-white'
                  : 'border-line text-navy hover:border-brand',
              )}
            >
              {s.nameAr}
              {(units.get(s.testId) ?? 0) > 1 ? <span dir="ltr"> ({s.unit})</span> : null}
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-medium text-navy">
          {current.nameAr}{' '}
          <span dir="ltr" className="text-sm text-muted">
            ({current.unit})
          </span>
        </p>
        {rangeText ? (
          <p className="flex items-center gap-2 text-sm text-muted">
            <span aria-hidden="true" className="inline-block size-3 rounded-sm bg-whatsapp/20" />
            {rangeText}
          </p>
        ) : null}
      </div>

      <div
        dir="ltr"
        className="h-64 w-full"
        role="img"
        aria-label={`${current.nameAr}: ${current.points.map((p) => `${fullDate(p.at)} ${p.value}`).join('، ')}`}
      >
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 12, right: 12, bottom: 4, left: 0 }}>
            <CartesianGrid stroke="#E3EAF3" vertical={false} />
            {current.refLow !== null || current.refHigh !== null ? (
              <ReferenceArea
                y1={current.refLow ?? domain[0]}
                y2={current.refHigh ?? domain[1]}
                fill="#25A55F"
                fillOpacity={0.12}
                stroke="none"
                ifOverflow="hidden"
              />
            ) : null}
            <XAxis
              dataKey="label"
              tick={{ fill: '#46546E', fontSize: 12 }}
              tickLine={false}
              axisLine={{ stroke: '#E3EAF3' }}
              reversed
            />
            <YAxis
              domain={domain}
              orientation="right"
              tick={{ fill: '#46546E', fontSize: 12 }}
              tickLine={false}
              axisLine={false}
              width={44}
            />
            <Tooltip
              formatter={(v) => [`${v} ${current.unit}`, current.nameAr]}
              labelFormatter={(_, p) => (p[0] ? fullDate((p[0].payload as { at: string }).at) : '')}
              contentStyle={{
                borderRadius: 12,
                borderColor: '#E3EAF3',
                direction: 'rtl',
                fontFamily: 'inherit',
              }}
            />
            <Line
              type="monotone"
              dataKey="value"
              stroke="#1E88D9"
              strokeWidth={2.5}
              isAnimationActive={false}
              dot={(props: {
                cx?: number;
                cy?: number;
                payload?: { flag: string | null };
                index?: number;
              }) => (
                <circle
                  key={props.index}
                  cx={props.cx}
                  cy={props.cy}
                  r={5}
                  fill={
                    props.payload?.flag === 'NORMAL' || !props.payload?.flag ? '#1E88D9' : '#E0313B'
                  }
                  stroke="#fff"
                  strokeWidth={2}
                />
              )}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <p className="rounded-xl bg-surface px-4 py-3 text-sm text-muted">{disclaimer}</p>
    </div>
  );
}
