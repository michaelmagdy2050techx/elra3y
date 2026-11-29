import { Alert, Button, Spinner, TextAreaField, TextField } from '@alraei/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PageHeader, Panel } from '../components/layout';
import { api, errorMessage } from '../lib/api';

type Settings = Record<string, unknown>;
interface Template {
  key: string;
  body: string;
  providerTemplateName: string | null;
  variables: string[];
}

const NUMBER_KEYS = [
  [
    'booking',
    [
      'booking.cancellationWindowHours',
      'booking.maxDaysAhead',
      'booking.minLeadMinutes',
      'booking.reminderHoursBefore',
    ],
  ],
  ['results', ['results.linkValidityDays', 'results.unopenedAlertDays']],
] as const;

export function SettingsPage() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['settings'], queryFn: () => api<Settings>('/admin/settings') });
  const [f, setF] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (!q.data) return;
    setF(
      Object.fromEntries(
        Object.entries(q.data).map(([k, v]) => [
          k,
          Array.isArray(v) ? v.join('، ') : String(v ?? ''),
        ]),
      ),
    );
  }, [q.data]);

  const save = useMutation({
    mutationFn: () =>
      api('/admin/settings', 'PATCH', {
        'contact.phones': (f['contact.phones'] ?? '')
          .split(/[,،]/)
          .map((s) => s.trim())
          .filter(Boolean),
        'contact.whatsapp': f['contact.whatsapp'],
        'contact.email': f['contact.email'],
        'contact.workingHoursText': f['contact.workingHoursText'],
        'privacy.policyVersion': f['privacy.policyVersion'],
        ...Object.fromEntries(
          NUMBER_KEYS.flatMap(([, keys]) => keys.map((k) => [k, Number(f[k])])),
        ),
      }),
    onSuccess: () => {
      setMsg({ tone: 'success', text: t('common.saved') });
      void qc.invalidateQueries({ queryKey: ['settings'] });
    },
    onError: (err) => setMsg({ tone: 'error', text: errorMessage(err) }),
  });

  if (!q.data) return <Spinner className="size-8 text-brand" />;
  const field = (k: string) => ({
    value: f[k] ?? '',
    onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }),
  });

  return (
    <>
      <PageHeader title={t('settings.title')} />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
        className="space-y-6"
      >
        <Panel title={t('settings.contact')}>
          <div className="grid gap-4 md:grid-cols-2">
            <TextField label={t('settings.phones')} dir="ltr" {...field('contact.phones')} />
            <TextField label={t('settings.whatsapp')} dir="ltr" {...field('contact.whatsapp')} />
            <TextField
              label={t('settings.email')}
              type="email"
              dir="ltr"
              {...field('contact.email')}
            />
            <TextField label={t('settings.hoursText')} {...field('contact.workingHoursText')} />
          </div>
        </Panel>
        {NUMBER_KEYS.map(([group, keys]) => (
          <Panel key={group} title={t(`settings.${group}`)}>
            <div className="grid gap-4 md:grid-cols-2">
              {keys.map((k) => (
                <TextField
                  key={k}
                  label={t(`settings.${k.split('.')[1]}`)}
                  type="number"
                  min="0"
                  {...field(k)}
                />
              ))}
            </div>
          </Panel>
        ))}
        <Panel title={t('settings.privacy')}>
          <TextField
            label={t('settings.policyVersion')}
            hint={t('settings.policyHint')}
            dir="ltr"
            {...field('privacy.policyVersion')}
            className="max-w-sm"
          />
        </Panel>
        {msg ? <Alert tone={msg.tone}>{msg.text}</Alert> : null}
        <Button type="submit" size="lg" disabled={save.isPending}>
          {t('common.save')}
        </Button>
      </form>
      <Templates />
    </>
  );
}

function Templates() {
  const { t } = useTranslation();
  const q = useQuery({
    queryKey: ['templates'],
    queryFn: () => api<Template[]>('/admin/message-templates'),
  });
  return (
    <Panel title={t('settings.templates')} className="mt-8">
      {!q.data ? (
        <Spinner className="text-brand" />
      ) : (
        <div className="space-y-6">
          {q.data.map((tpl) => (
            <TemplateForm key={tpl.key} tpl={tpl} />
          ))}
        </div>
      )}
    </Panel>
  );
}

function TemplateForm({ tpl }: { tpl: Template }) {
  const { t } = useTranslation();
  const [body, setBody] = useState(tpl.body);
  const [name, setName] = useState(tpl.providerTemplateName ?? '');
  const save = useMutation({
    mutationFn: () =>
      api(`/admin/message-templates/${tpl.key}`, 'PATCH', {
        body,
        providerTemplateName: name || null,
      }),
  });
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
      className="space-y-3 border-b border-line pb-6 last:border-0 last:pb-0"
    >
      <h3 className="font-bold text-navy">{t(`settings.template_${tpl.key}`)}</h3>
      <TextAreaField
        label={t('settings.templates')}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        hint={t('settings.variables', { vars: tpl.variables.map((v) => `{{${v}}}`).join(' ') })}
        rows={3}
      />
      <TextField
        label={t('settings.templateName')}
        value={name}
        onChange={(e) => setName(e.target.value)}
        dir="ltr"
        className="max-w-sm"
      />
      <div className="flex items-center gap-3">
        <Button type="submit" variant="outline" disabled={save.isPending}>
          {t('common.save')}
        </Button>
        {save.isSuccess ? <span className="text-sm text-whatsapp">{t('common.saved')}</span> : null}
        {save.error ? <span className="text-sm text-blood">{errorMessage(save.error)}</span> : null}
      </div>
    </form>
  );
}
