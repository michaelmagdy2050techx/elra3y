import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, type TestApp } from './helpers/app.js';
import { createBranch, createStaff, loginStaff, STAFF_PASSWORD } from './helpers/fixtures.js';

describe('Staff login with second factor', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
  });
  beforeEach(() => t.reset());
  afterAll(() => t.close());

  it('requires the OTP after a correct password', async () => {
    const branch = await createBranch(t);
    const staff = await createStaff(t, 'RECEPTIONIST', [branch.id]);
    const c = await t.client();

    const login = await c
      .post('/api/auth/staff/login', { email: staff.email.toUpperCase(), password: STAFF_PASSWORD })
      .expect(200);
    expect(login.body.challengeId).toBeTruthy();
    // لسه مدخلش: الباسورد لوحده مش كفاية
    await c.get('/api/auth/staff/me').expect(401);
    expect(t.outbox.lastTo(staff.email)?.text).toBe('123456');

    await c
      .post('/api/auth/staff/verify', { challengeId: login.body.challengeId, code: '123456' })
      .expect(200);
    const me = await c.get('/api/auth/staff/me').expect(200);
    expect(me.body).toMatchObject({ email: staff.email, role: 'RECEPTIONIST' });
    expect(me.body).not.toHaveProperty('passwordHash');
  });

  it('gives the same answer for a wrong password and an unknown email', async () => {
    const staff = await createStaff(t, 'ADMIN', []);
    const c = await t.client();
    const wrong = await c
      .post('/api/auth/staff/login', { email: staff.email, password: 'nope' })
      .expect(401);
    const unknown = await c
      .post('/api/auth/staff/login', { email: 'ghost@test.local', password: 'nope' })
      .expect(401);
    expect(wrong.body).toEqual(unknown.body);
    expect(await t.prisma.auditLog.count({ where: { action: 'auth.staff.login_failed' } })).toBe(2);
  });

  it('blocks inactive staff', async () => {
    const staff = await createStaff(t, 'ADMIN', [], { isActive: false });
    await (
      await t.client()
    )
      .post('/api/auth/staff/login', { email: staff.email, password: STAFF_PASSWORD })
      .expect(401);
  });

  it('ends an active session immediately when staff is deactivated', async () => {
    const staff = await createStaff(t, 'ADMIN', []);
    const c = await loginStaff(t, staff.email);
    await c.get('/api/auth/staff/me').expect(200);
    await t.prisma.staffUser.update({ where: { id: staff.id }, data: { isActive: false } });
    await c.get('/api/auth/staff/me').expect(401);
  });

  it('rejects a wrong second-factor code', async () => {
    const staff = await createStaff(t, 'ADMIN', []);
    const c = await t.client();
    const login = await c
      .post('/api/auth/staff/login', { email: staff.email, password: STAFF_PASSWORD })
      .expect(200);
    const res = await c
      .post('/api/auth/staff/verify', { challengeId: login.body.challengeId, code: '999999' })
      .expect(400);
    expect(res.body.error.code).toBe('OTP_INVALID');
  });

  it('rate limits password attempts per email', async () => {
    const staff = await createStaff(t, 'ADMIN', []);
    const c = await t.client();
    for (let i = 0; i < 10; i++) {
      await c.post('/api/auth/staff/login', { email: staff.email, password: 'nope' }).expect(401);
    }
    await c
      .post('/api/auth/staff/login', { email: staff.email, password: STAFF_PASSWORD })
      .expect(429);
  });
});
