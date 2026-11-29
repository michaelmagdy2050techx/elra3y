import { createHmac } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, type TestApp } from './helpers/app.js';

const sign = (body: string) =>
  `sha256=${createHmac('sha256', 'test-app-secret').update(body).digest('hex')}`;

const statusBody = (id: string, status: string, timestamp = '1764400000') =>
  JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [{ changes: [{ value: { statuses: [{ id, status, timestamp }] } }] }],
  });

describe('WhatsApp status webhook', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
  });
  beforeEach(() => t.reset());
  afterAll(() => t.close());

  const post = (body: string, signature = sign(body)) =>
    request(t.app.getHttpServer())
      .post('/api/webhooks/whatsapp')
      .set('content-type', 'application/json')
      .set('x-hub-signature-256', signature)
      .send(body);

  const makeLog = () =>
    t.prisma.messageLog.create({
      data: {
        channel: 'WHATSAPP',
        templateKey: 'result_ready',
        to: '+201000000000',
        status: 'SENT',
        providerMessageId: 'wamid.1',
      },
    });

  it('answers the Meta verification challenge', async () => {
    const res = await request(t.app.getHttpServer())
      .get('/api/webhooks/whatsapp')
      .query({
        'hub.mode': 'subscribe',
        'hub.verify_token': 'test-verify-token',
        'hub.challenge': '42',
      })
      .expect(200);
    expect(res.text).toBe('42');
    await request(t.app.getHttpServer())
      .get('/api/webhooks/whatsapp')
      .query({ 'hub.mode': 'subscribe', 'hub.verify_token': 'wrong', 'hub.challenge': '42' })
      .expect(403);
  });

  it('rejects unsigned or forged payloads', async () => {
    const log = await makeLog();
    const body = statusBody('wamid.1', 'read');
    await post(body, 'sha256=deadbeef').expect(403);
    await request(t.app.getHttpServer())
      .post('/api/webhooks/whatsapp')
      .set('content-type', 'application/json')
      .send(body)
      .expect(403);
    expect((await t.prisma.messageLog.findUniqueOrThrow({ where: { id: log.id } })).status).toBe(
      'SENT',
    );
  });

  it('records delivered and read, and never goes backwards', async () => {
    const log = await makeLog();
    await post(statusBody('wamid.1', 'delivered', '1764400100')).expect(200);
    await post(statusBody('wamid.1', 'read', '1764400200')).expect(200);
    // Meta ممكن تبعت الحالات متلخبطة الترتيب
    await post(statusBody('wamid.1', 'delivered', '1764400300')).expect(200);

    const updated = await t.prisma.messageLog.findUniqueOrThrow({ where: { id: log.id } });
    expect(updated.status).toBe('READ');
    expect(updated.deliveredAt?.getTime()).toBe(1764400100_000);
    expect(updated.readAt?.getTime()).toBe(1764400200_000);
  });

  it('records failures with the reason', async () => {
    const log = await makeLog();
    const body = JSON.stringify({
      entry: [
        {
          changes: [
            {
              value: {
                statuses: [
                  {
                    id: 'wamid.1',
                    status: 'failed',
                    timestamp: '1764400100',
                    errors: [{ code: 131026, title: 'Message undeliverable' }],
                  },
                ],
              },
            },
          ],
        },
      ],
    });
    await post(body).expect(200);
    const updated = await t.prisma.messageLog.findUniqueOrThrow({ where: { id: log.id } });
    expect(updated).toMatchObject({ status: 'FAILED', error: '131026: Message undeliverable' });
  });

  it('ignores statuses for unknown messages', async () => {
    await post(statusBody('wamid.unknown', 'read')).expect(200);
  });
});
