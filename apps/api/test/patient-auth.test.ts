import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, type TestApp } from './helpers/app.js';
import { loginPatient } from './helpers/fixtures.js';

const PHONE = '01012345678';
const E164 = '+201012345678';

describe('Patient OTP login', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
  });
  beforeEach(() => t.reset());
  afterAll(() => t.close());

  it('sends the OTP on WhatsApp without storing the code', async () => {
    const c = await t.client();
    const res = await c.post('/api/auth/patient/otp', { phone: PHONE }).expect(202);
    expect(res.body).toEqual({ expiresInSeconds: 300 });

    const sent = t.outbox.lastTo(E164, 'otp');
    expect(sent?.channel).toBe('WHATSAPP');
    expect(sent?.text).toContain('123456');

    const log = await t.prisma.messageLog.findFirstOrThrow({ where: { to: E164 } });
    expect(log.status).toBe('SENT');
    expect(JSON.stringify(log.variables)).not.toContain('123456');
    const challenge = await t.prisma.otpChallenge.findFirstOrThrow({ where: { target: E164 } });
    expect(challenge.codeHash).not.toContain('123456');
  });

  it('rejects an invalid phone number', async () => {
    const res = await (
      await t.client()
    )
      .post('/api/auth/patient/otp', { phone: '0123' })
      .expect(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('requires privacy consent to verify', async () => {
    const c = await t.client();
    await c.post('/api/auth/patient/otp', { phone: PHONE }).expect(202);
    const res = await c
      .post('/api/auth/patient/verify', { phone: PHONE, code: '123456' })
      .expect(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('creates an account, records consent and sets httpOnly cookies', async () => {
    const c = await t.client();
    await c.post('/api/auth/patient/otp', { phone: PHONE }).expect(202);
    const res = await c
      .post('/api/auth/patient/verify', {
        phone: PHONE,
        code: '123456',
        acceptPrivacyPolicy: true,
      })
      .expect(200);
    expect(res.body).toEqual({ isNewAccount: true });

    const cookies = ([] as string[]).concat(res.headers['set-cookie'] ?? []);
    const access = cookies.find((x) => x.startsWith('rs_pt_at='));
    const refresh = cookies.find((x) => x.startsWith('rs_pt_rt='));
    expect(access).toMatch(/HttpOnly/i);
    expect(refresh).toMatch(/HttpOnly/i);
    expect(refresh).toMatch(/Path=\/api\/auth\/patient/);

    const me = await c.get('/api/auth/patient/me').expect(200);
    expect(me.body.phone).toBe(E164);
    expect(me.body.patientCode).toMatch(/^P-\d{6}$/);

    const consent = await t.prisma.consent.findFirstOrThrow({ where: { accountId: me.body.id } });
    expect(consent).toMatchObject({ type: 'DATA_PROCESSING', granted: true });
    expect(await t.prisma.auditLog.count({ where: { action: 'auth.patient.login' } })).toBe(1);
  });

  it('logs into the same account on the second login', async () => {
    await loginPatient(t, PHONE);
    const c = await t.client();
    await c.post('/api/auth/patient/otp', { phone: '+201012345678' }).expect(202);
    const res = await c
      .post('/api/auth/patient/verify', { phone: PHONE, code: '123456', acceptPrivacyPolicy: true })
      .expect(200);
    expect(res.body.isNewAccount).toBe(false);
    expect(await t.prisma.patientAccount.count()).toBe(1);
  });

  it('rejects a wrong code and locks after max attempts', async () => {
    const c = await t.client();
    await c.post('/api/auth/patient/otp', { phone: PHONE }).expect(202);
    for (let i = 4; i >= 1; i--) {
      const res = await c
        .post('/api/auth/patient/verify', {
          phone: PHONE,
          code: '000000',
          acceptPrivacyPolicy: true,
        })
        .expect(400);
      expect(res.body.error).toMatchObject({
        code: 'OTP_INVALID',
        details: { remainingAttempts: i },
      });
    }
    await c
      .post('/api/auth/patient/verify', { phone: PHONE, code: '000000', acceptPrivacyPolicy: true })
      .expect(400);
    // حتى الكود الصح مبقاش ينفع بعد ما الكود اتقفل
    const res = await c
      .post('/api/auth/patient/verify', { phone: PHONE, code: '123456', acceptPrivacyPolicy: true })
      .expect(400);
    expect(res.body.error.code).toBe('OTP_LOCKED');
  });

  it('rejects an expired code', async () => {
    const c = await t.client();
    await c.post('/api/auth/patient/otp', { phone: PHONE }).expect(202);
    await t.prisma.otpChallenge.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
    const res = await c
      .post('/api/auth/patient/verify', { phone: PHONE, code: '123456', acceptPrivacyPolicy: true })
      .expect(400);
    expect(res.body.error.code).toBe('OTP_INVALID');
  });

  it('accepts a code only once', async () => {
    const c = await loginPatient(t, PHONE);
    const res = await c
      .post('/api/auth/patient/verify', { phone: PHONE, code: '123456', acceptPrivacyPolicy: true })
      .expect(400);
    expect(res.body.error.code).toBe('OTP_INVALID');
  });

  it('rate limits OTP sending per phone', async () => {
    const c = await t.client();
    for (let i = 0; i < 3; i++) await c.post('/api/auth/patient/otp', { phone: PHONE }).expect(202);
    const res = await c.post('/api/auth/patient/otp', { phone: PHONE }).expect(429);
    expect(res.body.error.code).toBe('RATE_LIMITED');
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('rotates refresh tokens and detects reuse', async () => {
    const c = await loginPatient(t, PHONE);
    // نحتفظ بالـ refresh token القديم
    const oldCookie = c.agent.jar.getCookie('rs_pt_rt', {
      domain: '127.0.0.1',
      path: '/api/auth/patient',
      script: false,
      secure: false,
    });
    expect(oldCookie).toBeTruthy();

    await c.post('/api/auth/patient/refresh').expect(200);
    await c.get('/api/auth/patient/me').expect(200);

    // حد تاني بيستخدم التوكن القديم: كل الجلسات تتقفل
    const attacker = await t.client();
    attacker.agent.jar.setCookie(
      `rs_pt_rt=${oldCookie!.value}; Path=/api/auth/patient`,
      '127.0.0.1',
      '/',
    );
    const res = await attacker.post('/api/auth/patient/refresh').expect(401);
    expect(res.body.error.code).toBe('SESSION_INVALID');

    await c.get('/api/auth/patient/me').expect(401);
    expect(await t.prisma.auditLog.count({ where: { action: 'auth.refresh_reuse' } })).toBe(1);
  });

  it('logs out and revokes the session', async () => {
    const c = await loginPatient(t, PHONE);
    await c.post('/api/auth/patient/logout').expect(200);
    await c.get('/api/auth/patient/me').expect(401);
    expect(await t.prisma.authSession.count({ where: { revokedAt: null } })).toBe(0);
  });

  it('falls back to SMS when WhatsApp fails', async () => {
    const whatsapp = t.app.get<{ send: () => Promise<never> }>(
      (await import('../src/messaging/channel.js')).WHATSAPP_DRIVER,
    );
    const original = whatsapp.send;
    whatsapp.send = () => Promise.reject(new Error('WhatsApp down'));
    try {
      await (await t.client()).post('/api/auth/patient/otp', { phone: PHONE }).expect(202);
    } finally {
      whatsapp.send = original;
    }
    const logs = await t.prisma.messageLog.findMany({ orderBy: { createdAt: 'asc' } });
    expect(logs.map((l) => [l.channel, l.status])).toEqual([
      ['WHATSAPP', 'FAILED'],
      ['SMS', 'SENT'],
    ]);
  });
});
