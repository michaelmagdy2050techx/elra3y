import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, type TestApp } from './helpers/app.js';

describe('CSRF protection', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
    await t.reset();
  });
  afterAll(() => t.close());

  it('rejects state-changing requests without a token', async () => {
    const res = await request(t.app.getHttpServer())
      .post('/api/auth/patient/otp')
      .send({ phone: '01012345678' })
      .expect(403);
    expect(res.body.error.code).toBe('CSRF_INVALID');
  });

  it('rejects a header that does not match the cookie', async () => {
    const agent = request.agent(t.app.getHttpServer());
    await agent.get('/api/auth/csrf').expect(200);
    const res = await agent
      .post('/api/auth/patient/otp')
      .set('x-csrf-token', 'forged')
      .send({ phone: '01012345678' })
      .expect(403);
    expect(res.body.error.code).toBe('CSRF_INVALID');
  });

  it('issues an httpOnly csrf cookie', async () => {
    const res = await request(t.app.getHttpServer()).get('/api/auth/csrf').expect(200);
    const cookie = String(res.headers['set-cookie']);
    expect(cookie).toMatch(/rs_csrf=/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
  });
});
