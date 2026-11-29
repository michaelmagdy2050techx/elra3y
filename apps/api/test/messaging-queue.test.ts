import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  SMS_DRIVER,
  WHATSAPP_DRIVER,
  type MessageChannelDriver,
} from '../src/messaging/channel.js';
import { MessagingService } from '../src/messaging/messaging.service.js';
import { createTestApp, type TestApp } from './helpers/app.js';
import { waitFor } from './helpers/wait.js';

const TO = '+201011111111';

describe('Message queue', () => {
  let t: TestApp;
  let messaging: MessagingService;
  let whatsapp: MessageChannelDriver;
  let originalSend: MessageChannelDriver['send'];

  beforeAll(async () => {
    t = await createTestApp();
    messaging = t.app.get(MessagingService);
    whatsapp = t.app.get(WHATSAPP_DRIVER);
    originalSend = whatsapp.send.bind(whatsapp);
  });
  beforeEach(async () => {
    whatsapp.send = originalSend;
    await t.reset();
  });
  afterAll(() => t.close());

  const statusOf = async (id: string) =>
    (await t.prisma.messageLog.findUniqueOrThrow({ where: { id } })).status;

  it('sends queued messages through the worker and records them', async () => {
    const log = await messaging.enqueue({
      to: TO,
      templateKey: 'booking_confirmation',
      variables: { name: 'سارة', code: 'RS-26-000001', date: 'بكرة', place: 'الفرع', total: '100' },
    });
    expect(log.status).toBe('QUEUED');
    await waitFor(async () => (await statusOf(log.id)) === 'SENT');
    const sent = t.outbox.lastTo(TO, 'booking_confirmation');
    expect(sent?.text).toContain('RS-26-000001');
    expect(sent?.providerTemplateName).toBe('alraei_booking_confirmation');
  });

  it('uses the admin-edited template text when present', async () => {
    await t.prisma.messageTemplate.create({
      data: { key: 'follow_up', body: 'نص معدل {{name}}', providerTemplateName: 'custom' },
    });
    const log = await messaging.enqueue({
      to: TO,
      templateKey: 'follow_up',
      variables: { name: 'منى' },
    });
    await waitFor(async () => (await statusOf(log.id)) === 'SENT');
    expect(t.outbox.lastTo(TO)?.text).toBe('نص معدل منى');
  });

  it('retries, then falls back to SMS after the last WhatsApp attempt', async () => {
    let calls = 0;
    whatsapp.send = () => {
      calls++;
      return Promise.reject(new Error('WhatsApp down'));
    };
    const log = await messaging.enqueue({
      to: TO,
      templateKey: 'result_ready',
      variables: { name: 'أحمد', link: 'https://x' },
    });
    const sms = await waitFor(() =>
      t.prisma.messageLog.findFirst({ where: { channel: 'SMS', to: TO, status: 'SENT' } }),
    );
    const wa = await t.prisma.messageLog.findUniqueOrThrow({ where: { id: log.id } });
    expect(calls).toBe(2); // MESSAGE_MAX_ATTEMPTS=2 في الاختبارات
    expect(wa).toMatchObject({ status: 'FAILED', attempts: 2, error: 'WhatsApp down' });
    expect(sms.templateKey).toBe('result_ready');
    expect(t.outbox.lastTo(TO)?.channel).toBe('SMS');
  });

  it('does not fall back to SMS when not allowed', async () => {
    whatsapp.send = () => Promise.reject(new Error('down'));
    const log = await messaging.enqueue({
      to: TO,
      templateKey: 'follow_up',
      variables: { name: 'x' },
      smsFallback: false,
    });
    await waitFor(async () => (await statusOf(log.id)) === 'FAILED');
    await new Promise((r) => setTimeout(r, 200));
    expect(await t.prisma.messageLog.count({ where: { channel: 'SMS' } })).toBe(0);
  });

  it('sends scheduled messages at their time', async () => {
    const sendAt = new Date(Date.now() + 400);
    const log = await messaging.enqueue(
      { to: TO, templateKey: 'booking_reminder', variables: { name: 'x' } },
      { sendAt, jobId: 'reminder:test-1' },
    );
    expect(log.scheduledFor?.getTime()).toBe(sendAt.getTime());
    await new Promise((r) => setTimeout(r, 150));
    expect(await statusOf(log.id)).toBe('QUEUED');
    await waitFor(async () => (await statusOf(log.id)) === 'SENT');
    expect(Date.now()).toBeGreaterThanOrEqual(sendAt.getTime());
  });

  it('cancels a scheduled message before it is sent', async () => {
    const log = await messaging.enqueue(
      { to: TO, templateKey: 'booking_reminder', variables: { name: 'x' } },
      { sendAt: new Date(Date.now() + 60_000), jobId: 'reminder:test-2' },
    );
    expect(await messaging.cancelScheduled('reminder:test-2')).toBe(true);
    expect(await statusOf(log.id)).toBe('CANCELLED');
    expect(await messaging.cancelScheduled('reminder:test-2')).toBe(false);
  });

  it('refuses to queue messages with secret variables', async () => {
    await expect(
      messaging.enqueue({
        to: TO,
        templateKey: 'otp',
        variables: { code: '1' },
        redactVariables: true,
      }),
    ).rejects.toThrow(/sendNow/);
  });

  it('keeps the SMS driver available', () => {
    expect(t.app.get<MessageChannelDriver>(SMS_DRIVER).channel).toBe('SMS');
  });
});
