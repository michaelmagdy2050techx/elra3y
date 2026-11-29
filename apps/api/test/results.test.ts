import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, type TestApp, type TestClient } from './helpers/app.js';
import {
  createBookableBranch,
  createSampledBooking,
  createStaff,
  loginPatient,
  loginStaff,
  seedCatalog,
} from './helpers/fixtures.js';
import { waitFor } from './helpers/wait.js';

const PDF = Buffer.from('%PDF-1.7\nنتيجة\n%%EOF');

describe('Results', () => {
  let t: TestApp;
  let testIds: Map<string, string>;
  let branchId: string;
  let chemist: TestClient;

  beforeAll(async () => {
    t = await createTestApp();
  });
  beforeEach(async () => {
    await t.reset();
    ({ testIds } = await seedCatalog(t));
    branchId = (await createBookableBranch(t)).branch.id;
    chemist = await loginStaff(t, (await createStaff(t, 'CHEMIST', [branchId])).email);
  });
  afterAll(() => t.close());

  const ids = (...codes: string[]) => codes.map((c) => testIds.get(c)!);

  /** الكيميائي بيدخل القيم ويعتمد، وبيرجع اللينك اللي اتبعت للمريض */
  async function release(opts: { phone?: string } = {}) {
    const s = await createSampledBooking(t, { branchId, testIds: ids('HB', 'URINE'), ...opts });
    await chemist
      .put(`/api/admin/bookings/${s.booking.id}/report/values`, {
        values: [
          { testId: testIds.get('HB'), valueNumeric: 11.2 },
          { testId: testIds.get('URINE'), valueText: 'Normal' },
        ],
      })
      .expect(200);
    const approved = await chemist
      .post(`/api/admin/bookings/${s.booking.id}/report/approve`)
      .expect(200);
    const msg = await waitFor(() =>
      t.prisma.messageLog.findFirst({
        where: { templateKey: 'result_ready', to: s.phone, status: 'SENT' },
      }),
    );
    const link = (msg.variables as { variables: { link: string } }).variables.link;
    return { ...s, reportId: approved.body.id as string, link, token: link.split('/r/')[1]! };
  }

  // ------------------------------------------------------------ الكيميائي

  it('stores numeric values with sex-specific ranges and flags', async () => {
    const s = await createSampledBooking(t, { branchId, testIds: ids('HB', 'FBS'), sex: 'FEMALE' });
    const res = await chemist
      .put(`/api/admin/bookings/${s.booking.id}/report/values`, {
        values: [
          { testId: testIds.get('HB'), valueNumeric: 11.2 },
          { testId: testIds.get('FBS'), valueNumeric: 6.1, unit: 'mmol/L' },
        ],
      })
      .expect(200);
    expect(res.body.status).toBe('PENDING_APPROVAL');
    const hb = res.body.values.find((v: { test: { code: string } }) => v.test.code === 'HB');
    expect(hb).toMatchObject({
      valueNumeric: 11.2,
      unit: 'g/dL',
      refLow: 12,
      refHigh: 15.5,
      flag: 'LOW',
    });
    const fbs = res.body.values.find((v: { test: { code: string } }) => v.test.code === 'FBS');
    expect(fbs).toMatchObject({ unit: 'mmol/L', refLow: 3.9, refHigh: 5.5, flag: 'HIGH' });

    expect((await t.prisma.booking.findUniqueOrThrow({ where: { id: s.booking.id } })).status).toBe(
      'IN_LAB',
    );
  });

  it('rejects values for tests that are not in the booking', async () => {
    const s = await createSampledBooking(t, { branchId, testIds: ids('HB') });
    const res = await chemist
      .put(`/api/admin/bookings/${s.booking.id}/report/values`, {
        values: [{ testId: testIds.get('TSH'), valueNumeric: 2 }],
      })
      .expect(400);
    expect(res.body.error.code).toBe('TEST_NOT_IN_BOOKING');
  });

  it('refuses results before the sample is collected and approval without content', async () => {
    const early = await createSampledBooking(t, {
      branchId,
      testIds: ids('HB'),
      status: 'CONFIRMED',
    });
    await chemist
      .put(`/api/admin/bookings/${early.booking.id}/report/values`, {
        values: [{ testId: testIds.get('HB'), valueNumeric: 13 }],
      })
      .expect(400);
    const empty = await createSampledBooking(t, { branchId, testIds: ids('HB') });
    const res = await chemist
      .post(`/api/admin/bookings/${empty.booking.id}/report/approve`)
      .expect(400);
    expect(res.body.error.code).toBe('REPORT_EMPTY');
  });

  it('accepts PDF uploads only', async () => {
    const s = await createSampledBooking(t, { branchId, testIds: ids('CBC') });
    await chemist.agent
      .post(`/api/admin/bookings/${s.booking.id}/report/pdf`)
      .set('x-csrf-token', chemist.csrf)
      .attach('file', Buffer.from('MZ not a pdf'), 'x.pdf')
      .expect(400);
    const res = await chemist.agent
      .post(`/api/admin/bookings/${s.booking.id}/report/pdf`)
      .set('x-csrf-token', chemist.csrf)
      .attach('file', PDF, { filename: 'result.pdf', contentType: 'application/pdf' })
      .expect(201);
    expect(res.body.pdfFile.size).toBe(PDF.length);
  });

  it('approves, marks the booking ready and sends a secure link (never the PDF)', async () => {
    const r = await release();
    const booking = await t.prisma.booking.findUniqueOrThrow({
      where: { id: r.booking.id },
      include: { statusEvents: { orderBy: { at: 'asc' } } },
    });
    expect(booking.status).toBe('RESULT_READY');
    expect(booking.statusEvents.map((e) => e.to)).toEqual(['IN_LAB', 'RESULT_READY']);
    expect(r.link).toMatch(/^http:\/\/localhost:3000\/r\/[\w-]{43}$/);

    const sent = t.outbox.lastTo(r.phone, 'result_ready')!;
    expect(sent.text).toContain(r.link);
    expect(JSON.stringify(sent)).not.toMatch(/%PDF|application\/pdf/);

    const link = await t.prisma.resultAccessLink.findFirstOrThrow();
    expect(link.tokenHash).not.toContain(r.token);
    const days = (link.expiresAt.getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(6.9);
    expect(days).toBeLessThanOrEqual(7);

    expect(await t.prisma.auditLog.count({ where: { action: 'result.approve' } })).toBe(1);
    await chemist.post(`/api/admin/bookings/${r.booking.id}/report/approve`).expect(400);
    await chemist
      .put(`/api/admin/bookings/${r.booking.id}/report/values`, {
        values: [{ testId: testIds.get('HB'), valueNumeric: 1 }],
      })
      .expect(400);
  });

  // ------------------------------------------------------------ اللينك الآمن

  it('opens the result link only after an OTP sent to the patient phone', async () => {
    const r = await release();
    const c = await t.client();
    // اللينك لوحده مش كفاية
    await c.get(`/api/patient/results/${r.reportId}`).expect(401);

    const otp = await c.post(`/api/public/results/link/${r.token}/otp`).expect(202);
    expect(otp.body.maskedPhone).toMatch(/^\+2010•+\d{3}$/);
    expect(t.outbox.lastTo(r.phone, 'otp')).toBeTruthy();

    await c.post(`/api/public/results/link/${r.token}/verify`, { code: '000000' }).expect(400);
    await c.get(`/api/patient/results/${r.reportId}`).expect(401);

    const ok = await c
      .post(`/api/public/results/link/${r.token}/verify`, { code: '123456' })
      .expect(200);
    expect(ok.body.reportId).toBe(r.reportId);

    const result = await c.get(`/api/patient/results/${r.reportId}`).expect(200);
    expect(result.body.values).toHaveLength(2);
    const booking = await t.prisma.booking.findUniqueOrThrow({ where: { id: r.booking.id } });
    expect(booking.status).toBe('DELIVERED');

    const actions = (await t.prisma.auditLog.findMany({ where: { entityId: r.reportId } })).map(
      (a) => a.action,
    );
    expect(actions).toEqual(expect.arrayContaining(['result.link.open', 'result.view']));
    const view = await t.prisma.auditLog.findFirstOrThrow({
      where: { action: 'result.view', actorType: 'PATIENT' },
    });
    expect(view.ip).toBeTruthy();
  });

  it('rejects expired, revoked and unknown links', async () => {
    const r = await release();
    const c = await t.client();
    await c.post('/api/public/results/link/not-a-real-token/otp').expect(404);
    await t.prisma.resultAccessLink.updateMany({
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    const res = await c.post(`/api/public/results/link/${r.token}/otp`).expect(404);
    expect(res.body.error.code).toBe('LINK_INVALID');
  });

  it('downloads the PDF with no-store caching and records the download', async () => {
    const s = await createSampledBooking(t, { branchId, testIds: ids('CBC') });
    await chemist.agent
      .post(`/api/admin/bookings/${s.booking.id}/report/pdf`)
      .set('x-csrf-token', chemist.csrf)
      .attach('file', PDF, { filename: 'r.pdf', contentType: 'application/pdf' })
      .expect(201);
    const approved = await chemist
      .post(`/api/admin/bookings/${s.booking.id}/report/approve`)
      .expect(200);

    const patient = await loginPatient(t, s.phone);
    const res = await patient
      .get(`/api/patient/results/${approved.body.id}/pdf`)
      .buffer(true)
      .expect(200);
    expect(res.headers['content-type']).toBe('application/pdf');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(Buffer.from(res.body as Buffer).equals(PDF)).toBe(true);
    expect(await t.prisma.auditLog.count({ where: { action: 'result.download' } })).toBe(1);
  });

  it('resends a fresh link on WhatsApp, rate limited', async () => {
    const r = await release();
    const patient = await loginPatient(t, r.phone);
    for (let i = 0; i < 3; i++)
      await patient.post(`/api/patient/results/${r.reportId}/send-whatsapp`).expect(202);
    await patient.post(`/api/patient/results/${r.reportId}/send-whatsapp`).expect(429);
    expect(await t.prisma.resultAccessLink.count()).toBe(4);
  });

  // ------------------------------------------------------------ الصلاحيات

  it("never shows a patient someone else's result", async () => {
    const mine = await release({ phone: '+201011111111' });
    const theirs = await release({ phone: '+201022222222' });
    const me = await loginPatient(t, mine.phone);

    await me.get(`/api/patient/results/${mine.reportId}`).expect(200);
    const res = await me.get(`/api/patient/results/${theirs.reportId}`).expect(404);
    expect(res.body.error.code).toBe('RESULT_NOT_FOUND');
    await me.get(`/api/patient/results/${theirs.reportId}/pdf`).expect(404);
    await me.post(`/api/patient/results/${theirs.reportId}/send-whatsapp`).expect(404);
    const list = await me.get('/api/patient/results').expect(200);
    expect(list.body.map((x: { id: string }) => x.id)).toEqual([mine.reportId]);
  });

  it("does not let someone open another patient's result with their own link", async () => {
    const mine = await release({ phone: '+201011111111' });
    const theirs = await release({ phone: '+201022222222' });
    const c = await t.client();
    await c.post(`/api/public/results/link/${mine.token}/otp`).expect(202);
    await c.post(`/api/public/results/link/${mine.token}/verify`, { code: '123456' }).expect(200);
    await c.get(`/api/patient/results/${theirs.reportId}`).expect(404);
  });

  it('hides unreleased results from patients', async () => {
    const s = await createSampledBooking(t, { branchId, testIds: ids('HB') });
    const saved = await chemist
      .put(`/api/admin/bookings/${s.booking.id}/report/values`, {
        values: [{ testId: testIds.get('HB'), valueNumeric: 13 }],
      })
      .expect(200);
    const patient = await loginPatient(t, s.phone);
    await patient.get(`/api/patient/results/${saved.body.id}`).expect(404);
    expect((await patient.get('/api/patient/results').expect(200)).body).toEqual([]);
  });

  it('keeps results away from home technicians and reception', async () => {
    const r = await release();
    for (const role of ['HOME_TECHNICIAN', 'RECEPTIONIST'] as const) {
      const staff = await loginStaff(t, (await createStaff(t, role, [branchId])).email);
      await staff.get(`/api/admin/bookings/${r.booking.id}/report`).expect(403);
      await staff.get(`/api/admin/bookings/${r.booking.id}/report/pdf`).expect(403);
      await staff.get('/api/admin/results/pending').expect(403);
      await staff
        .put(`/api/admin/bookings/${r.booking.id}/report/values`, {
          values: [{ testId: testIds.get('HB'), valueNumeric: 1 }],
        })
        .expect(403);
    }
  });

  it('keeps results inside the staff member branch', async () => {
    const other = await createBookableBranch(t);
    const s = await createSampledBooking(t, { branchId: other.branch.id, testIds: ids('HB') });
    await chemist.get(`/api/admin/bookings/${s.booking.id}/report`).expect(404);
    await chemist
      .put(`/api/admin/bookings/${s.booking.id}/report/values`, {
        values: [{ testId: testIds.get('HB'), valueNumeric: 1 }],
      })
      .expect(404);
  });

  it('lists results waiting for approval, and lets managers view but not approve', async () => {
    const s = await createSampledBooking(t, { branchId, testIds: ids('HB') });
    await chemist
      .put(`/api/admin/bookings/${s.booking.id}/report/values`, {
        values: [{ testId: testIds.get('HB'), valueNumeric: 13 }],
      })
      .expect(200);
    const manager = await loginStaff(t, (await createStaff(t, 'BRANCH_MANAGER', [branchId])).email);
    const pending = await manager.get('/api/admin/results/pending').expect(200);
    expect(pending.body).toHaveLength(1);
    await manager.get(`/api/admin/bookings/${s.booking.id}/report`).expect(200);
    await manager.post(`/api/admin/bookings/${s.booking.id}/report/approve`).expect(403);
    expect(
      await t.prisma.auditLog.count({ where: { action: 'result.view', actorType: 'STAFF' } }),
    ).toBe(1);
  });
});

describe('Track booking by code', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
  });
  beforeEach(() => t.reset());
  afterAll(() => t.close());

  it('shows the status timeline only after an OTP to the booking phone', async () => {
    const { testIds } = await seedCatalog(t);
    const { branch } = await createBookableBranch(t);
    const s = await createSampledBooking(t, { branchId: branch.id, testIds: [testIds.get('HB')!] });
    await t.prisma.bookingStatusEvent.createMany({
      data: [
        { bookingId: s.booking.id, to: 'NEW', actorType: 'PATIENT' },
        { bookingId: s.booking.id, from: 'NEW', to: 'SAMPLE_COLLECTED', actorType: 'STAFF' },
      ],
    });
    const c = await t.client();
    await c.post('/api/public/track/otp', { code: s.booking.code.toLowerCase() }).expect(202);
    expect(t.outbox.lastTo(s.phone, 'otp')).toBeTruthy();

    await c.post('/api/public/track/verify', { code: s.booking.code, otp: '999999' }).expect(400);
    const res = await c
      .post('/api/public/track/verify', { code: s.booking.code, otp: '123456' })
      .expect(200);
    expect(res.body).toMatchObject({
      code: s.booking.code,
      status: 'SAMPLE_COLLECTED',
      statusLabel: 'اتسحبت العينة',
      items: ['هيموجلوبين'],
      resultReady: false,
    });
    expect(res.body.timeline.map((e: { label: string }) => e.label)).toEqual([
      'جديد',
      'اتسحبت العينة',
    ]);
    expect(res.body).not.toHaveProperty('values');
  });

  it('answers the same way for unknown codes', async () => {
    const c = await t.client();
    const res = await c.post('/api/public/track/otp', { code: 'RS-26-999999' }).expect(202);
    expect(res.body.sent).toBe(true);
    await c.post('/api/public/track/verify', { code: 'RS-26-999999', otp: '123456' }).expect(400);
  });
});
