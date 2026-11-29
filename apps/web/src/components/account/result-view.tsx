'use client';

import { Alert, Badge, Button, Card, FLAG_LABELS, FLAG_TONES, Spinner } from '@alraei/ui';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { api, errorMessage } from '@/lib/api-client';
import { downloadFile } from '@/lib/download';
import { dateLabel } from '@/lib/format';
import { usePatient } from './use-patient';

interface Report {
  id: string;
  releasedAt: string;
  profile: { fullName: string };
  booking: { code: string; scheduledAt: string };
  pdfFile: { id: string } | null;
  values: {
    id: string;
    valueNumeric: number | null;
    valueText: string | null;
    unit: string | null;
    refLow: number | null;
    refHigh: number | null;
    refText: string | null;
    flag: string | null;
    test: { nameAr: string; nameEn: string };
  }[];
}

/** المعدل الطبيعي بالكلام بدل الرموز (< و > بيتعكسوا بين العربي والإنجليزي) */
function range(v: Report['values'][number]): ReactNode {
  if (v.refLow !== null && v.refHigh !== null) return `من ${v.refLow} لـ ${v.refHigh}`;
  if (v.refLow !== null) return `أكبر من ${v.refLow}`;
  if (v.refHigh !== null) return `أقل من ${v.refHigh}`;
  return v.refText ?? '—';
}

export function ResultView({ id }: { id: string }) {
  const t = useTranslations('result');
  const ta = useTranslations('account');
  const { me } = usePatient();
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    if (!me) return;
    api<Report>(`/patient/results/${id}`)
      .then(setReport)
      .catch((err) => setError(errorMessage(err)));
  }, [me, id]);

  if (error) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12">
        <Alert tone="error">{error}</Alert>
      </div>
    );
  }
  if (!report) {
    return (
      <div className="flex justify-center py-24">
        <Spinner className="size-8 text-brand" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8">
      <Link
        href="/account"
        className="inline-flex min-h-touch items-center text-sm text-muted hover:text-navy"
      >
        {t('back')}
      </Link>
      <header>
        <h1 className="text-3xl font-bold text-navy">{t('title')}</h1>
        <p className="mt-1 text-muted">
          {t('for', { name: report.profile.fullName })}، {dateLabel(report.booking.scheduledAt)}
        </p>
      </header>

      {report.values.length > 0 ? (
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead className="bg-surface text-muted">
              <tr>
                <th scope="col" className="px-4 py-3 text-start font-medium">
                  {t('test')}
                </th>
                <th scope="col" className="px-4 py-3 text-start font-medium">
                  {t('value')}
                </th>
                <th scope="col" className="hidden px-4 py-3 text-start font-medium sm:table-cell">
                  {t('range')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {report.values.map((v) => (
                <tr key={v.id}>
                  <th scope="row" className="px-4 py-3 text-start font-medium text-navy">
                    {v.test.nameAr}
                    <span className="mt-0.5 block text-xs font-normal text-muted sm:hidden">
                      {t('range')}: {range(v)}
                    </span>
                  </th>
                  <td className="px-4 py-3">
                    <span dir="ltr" className="font-bold text-navy">
                      {v.valueNumeric ?? v.valueText} {v.unit}
                    </span>
                    {v.flag ? (
                      <Badge tone={FLAG_TONES[v.flag]} className="ms-2">
                        {FLAG_LABELS[v.flag]}
                      </Badge>
                    ) : null}
                  </td>
                  <td className="hidden px-4 py-3 text-muted sm:table-cell">{range(v)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ) : (
        <Alert tone="neutral">{t('pdfOnly')}</Alert>
      )}

      <div className="flex flex-wrap gap-2">
        {report.pdfFile ? (
          <Button
            onClick={() =>
              downloadFile(`/patient/results/${report.id}/pdf`, `${report.booking.code}.pdf`)
            }
          >
            {ta('downloadPdf')}
          </Button>
        ) : null}
        <Button
          variant="whatsapp"
          disabled={sent}
          onClick={async () => {
            await api(`/patient/results/${report.id}/send-whatsapp`, { method: 'POST' });
            setSent(true);
          }}
        >
          {ta('sendWhatsapp')}
        </Button>
      </div>
      {sent ? <Alert tone="success">{ta('sentWhatsapp')}</Alert> : null}
      <p className="rounded-xl bg-surface px-4 py-3 text-sm text-muted">{ta('disclaimer')}</p>
    </div>
  );
}
