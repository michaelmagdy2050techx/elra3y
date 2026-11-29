import { Alert, Badge, Button, Segmented, Spinner, TextField } from '@alraei/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PageHeader, Panel, SimpleTable } from '../components/layout';
import { api, errorMessage } from '../lib/api';
import { dateTime } from '../lib/format';

interface Testimonial {
  id: string;
  displayName: string;
  rating: number;
  body: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  createdAt: string;
}

export function TestimonialsPage() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [status, setStatus] = useState<'PENDING' | 'APPROVED' | 'REJECTED'>('PENDING');
  const q = useQuery({
    queryKey: ['testimonials', status],
    queryFn: () => api<Testimonial[]>(`/admin/testimonials?status=${status}`),
  });
  const review = useMutation({
    mutationFn: ({ id, to }: { id: string; to: string }) =>
      api(`/admin/testimonials/${id}/review`, 'POST', { status: to }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['testimonials'] }),
  });
  return (
    <>
      <PageHeader title={t('testimonials.title')} />
      <Segmented
        label={t('testimonials.title')}
        value={status}
        onChange={setStatus}
        options={(['PENDING', 'APPROVED', 'REJECTED'] as const).map((s) => ({
          value: s,
          label: t(`testimonials.${s}`),
        }))}
        className="mb-4 max-w-md"
      />
      {!q.data ? (
        <Spinner className="text-brand" />
      ) : q.data.length === 0 ? (
        <p className="text-sm text-muted">{t('common.empty')}</p>
      ) : (
        <ul className="space-y-3">
          {q.data.map((x) => (
            <li key={x.id}>
              <Panel>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <p className="font-medium text-navy">
                      {x.displayName}{' '}
                      <span className="text-sm text-muted">
                        {t('testimonials.rating', { rating: x.rating })}
                      </span>
                    </p>
                    <p className="leading-relaxed text-navy">{x.body}</p>
                    <p className="text-xs text-muted">{dateTime(x.createdAt)}</p>
                  </div>
                  <div className="flex gap-2">
                    {x.status !== 'APPROVED' ? (
                      <Button onClick={() => review.mutate({ id: x.id, to: 'APPROVED' })}>
                        {t('testimonials.approve')}
                      </Button>
                    ) : null}
                    {x.status !== 'REJECTED' ? (
                      <Button
                        variant="ghost"
                        className="text-blood"
                        onClick={() => review.mutate({ id: x.id, to: 'REJECTED' })}
                      >
                        {t('testimonials.reject')}
                      </Button>
                    ) : null}
                  </div>
                </div>
              </Panel>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

interface DataRequest {
  id: string;
  type: 'EXPORT' | 'DELETE';
  status: 'PENDING' | 'COMPLETED' | 'REJECTED';
  deletionMode: string | null;
  note: string | null;
  createdAt: string;
  account: { id: string; phone: string | null; patientCode: string } | null;
}

export function DataRequestsPage() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['data-requests'],
    queryFn: () => api<DataRequest[]>('/admin/data-requests'),
  });
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const act = useMutation({
    mutationFn: ({ id, path, body }: { id: string; path: string; body: object }) =>
      api(`/admin/data-requests/${id}/${path}`, 'POST', body),
    onSuccess: () => {
      setRejecting(null);
      void qc.invalidateQueries({ queryKey: ['data-requests'] });
    },
  });
  return (
    <>
      <PageHeader title={t('dataRequests.title')} />
      {act.error ? (
        <Alert tone="error" className="mb-4">
          {errorMessage(act.error)}
        </Alert>
      ) : null}
      <Panel>
        {!q.data ? (
          <Spinner className="text-brand" />
        ) : (
          <SimpleTable
            head={[t('bookings.time'), t('patients.title'), t('bookings.status'), '']}
            empty={q.data.length === 0}
          >
            {q.data.map((r) => (
              <tr key={r.id}>
                <td className="px-5 py-3 whitespace-nowrap">{dateTime(r.createdAt)}</td>
                <td className="px-5 py-3">
                  {t(`dataRequests.${r.type}`)}
                  <span className="block text-xs text-muted">
                    {r.account?.patientCode ?? '—'} {r.note ? `، ${r.note}` : ''}
                  </span>
                </td>
                <td className="px-5 py-3">
                  <Badge
                    tone={
                      r.status === 'PENDING'
                        ? 'warning'
                        : r.status === 'COMPLETED'
                          ? 'success'
                          : 'neutral'
                    }
                  >
                    {t(`dataRequests.${r.status}`)}
                  </Badge>
                  {r.deletionMode ? (
                    <span className="block text-xs text-muted">
                      {t('dataRequests.mode', { mode: r.deletionMode })}
                    </span>
                  ) : null}
                </td>
                <td className="px-5 py-3">
                  {r.status === 'PENDING' && r.type === 'DELETE' ? (
                    rejecting === r.id ? (
                      <div className="flex flex-wrap items-end gap-2">
                        <TextField
                          label={t('dataRequests.rejectNote')}
                          value={note}
                          onChange={(e) => setNote(e.target.value)}
                        />
                        <Button
                          variant="outline"
                          disabled={note.trim().length < 3}
                          onClick={() => act.mutate({ id: r.id, path: 'reject', body: { note } })}
                        >
                          {t('dataRequests.reject')}
                        </Button>
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        <Button
                          variant="outline"
                          onClick={() =>
                            act.mutate({ id: r.id, path: 'complete', body: { mode: 'ANONYMIZE' } })
                          }
                        >
                          {t('dataRequests.anonymize')}
                        </Button>
                        <Button
                          className="bg-blood hover:bg-blood/90"
                          onClick={() =>
                            window.confirm(t('patients.hardDeleteHint')) &&
                            act.mutate({
                              id: r.id,
                              path: 'complete',
                              body: { mode: 'HARD_DELETE' },
                            })
                          }
                        >
                          {t('dataRequests.hardDelete')}
                        </Button>
                        <Button variant="ghost" onClick={() => setRejecting(r.id)}>
                          {t('dataRequests.reject')}
                        </Button>
                      </div>
                    )
                  ) : null}
                </td>
              </tr>
            ))}
          </SimpleTable>
        )}
      </Panel>
    </>
  );
}
