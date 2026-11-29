import { toZoned } from '@alraei/shared';
import { Badge, Button, Card, EmptyState, Spinner, TextField } from '@alraei/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '../components/layout';
import { api } from '../lib/api';
import { time } from '../lib/format';

interface Visit {
  id: string;
  code: string;
  status: 'CONFIRMED' | 'SAMPLE_COLLECTED';
  scheduledAt: string;
  address: string | null;
  addressNotes: string | null;
  zone: { name: string } | null;
  profile: { fullName: string };
  items: { nameSnapshot: string }[];
}

/** الفني بيشوف زياراته بس: الاسم والعنوان والتحاليل */
export function VisitsPage() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [day, setDay] = useState(toZoned(new Date()).date);
  const q = useQuery({
    queryKey: ['visits', day],
    queryFn: () => api<Visit[]>(`/technician/visits?date=${day}`),
  });
  const collect = useMutation({
    mutationFn: (id: string) =>
      api(`/technician/visits/${id}/status`, 'POST', { to: 'SAMPLE_COLLECTED' }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['visits'] }),
  });
  return (
    <>
      <PageHeader title={t('visits.title')} />
      <TextField
        label={t('visits.date')}
        type="date"
        value={day}
        onChange={(e) => setDay(e.target.value)}
        className="mb-6 max-w-xs"
      />
      {!q.data ? (
        <Spinner className="text-brand" />
      ) : q.data.length === 0 ? (
        <EmptyState title={t('visits.empty')} />
      ) : (
        <ul className="space-y-3">
          {q.data.map((v) => (
            <li key={v.id}>
              <Card className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-lg font-bold text-navy">{time(v.scheduledAt)}</p>
                    <p className="font-medium text-navy">{v.profile.fullName}</p>
                  </div>
                  {v.status === 'SAMPLE_COLLECTED' ? (
                    <Badge tone="success">{t('visits.collected')}</Badge>
                  ) : null}
                </div>
                <p className="text-navy">
                  {v.zone?.name}، {v.address}
                  {v.addressNotes ? (
                    <span className="block text-sm text-muted">{v.addressNotes}</span>
                  ) : null}
                </p>
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${v.address ?? ''} ${v.zone?.name ?? ''}`)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-touch items-center text-sm text-brand"
                >
                  {t('visits.map')}
                </a>
                <p className="text-sm text-muted">
                  {v.items.map((i) => i.nameSnapshot).join('، ')}
                </p>
                {v.status === 'CONFIRMED' ? (
                  <Button
                    className="w-full"
                    disabled={collect.isPending}
                    onClick={() => collect.mutate(v.id)}
                  >
                    {t('visits.markCollected')}
                  </Button>
                ) : null}
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
