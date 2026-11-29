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

const PHONE = '+201033333333';

describe('Patient portal', () => {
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

  /** زيارة بنتيجة معتمدة، بتاريخ قديم */
  async function visit(values: { code: string; value: number; unit?: string }[], daysAgo: number) {
    const s = await createSampledBooking(t, {
      branchId,
      phone: PHONE,
      testIds: values.map((v) => testIds.get(v.code)!),
    });
    await t.prisma.booking.update({
      where: { id: s.booking.id },
      data: { scheduledAt: new Date(Date.now() - daysAgo * 86_400_000) },
    });
    await chemist
      .put(`/api/admin/bookings/${s.booking.id}/report/values`, {
        values: values.map((v) => ({
          testId: testIds.get(v.code),
          valueNumeric: v.value,
          unit: v.unit,
        })),
      })
      .expect(200);
    await chemist.post(`/api/admin/bookings/${s.booking.id}/report/approve`).expect(200);
    return s;
  }

  it('manages family profiles', async () => {
    const c = await loginPatient(t, PHONE);
    const child = await c
      .post('/api/patient/profiles', {
        fullName: 'يوسف أحمد',
        relation: 'CHILD',
        sex: 'MALE',
        birthDate: '2016-03-01',
      })
      .expect(201);
    await c
      .patch(`/api/patient/profiles/${child.body.id}`, { fullName: 'يوسف أحمد محمود' })
      .expect(200);
    let list = await c.get('/api/patient/profiles').expect(200);
    expect(list.body.map((p: { fullName: string }) => p.fullName)).toEqual(['يوسف أحمد محمود']);

    await c.delete(`/api/patient/profiles/${child.body.id}`).expect(204);
    list = await c.get('/api/patient/profiles').expect(200);
    expect(list.body).toEqual([]);
    await c.post('/api/patient/profiles', { fullName: 'x', relation: 'SELF' }).expect(400);
  });

  it("cannot touch another account's family profile", async () => {
    const other = await loginPatient(t, '+201044444444');
    const theirs = await other
      .post('/api/patient/profiles', { fullName: 'حد تاني خالص', relation: 'SPOUSE' })
      .expect(201);
    const me = await loginPatient(t, PHONE);
    await me.patch(`/api/patient/profiles/${theirs.body.id}`, { fullName: 'اختراق' }).expect(404);
    await me.get(`/api/patient/profiles/${theirs.body.id}/trends`).expect(404);
    await me.get(`/api/patient/bookings?profileId=${theirs.body.id}`).expect(404);
  });

  it('builds numeric trends per test and unit with the disclaimer', async () => {
    await visit(
      [
        { code: 'FBS', value: 148 },
        { code: 'HBA1C', value: 7.8 },
      ],
      300,
    );
    await visit([{ code: 'FBS', value: 7.4, unit: 'mmol/L' }], 200);
    await visit(
      [
        { code: 'FBS', value: 108 },
        { code: 'HBA1C', value: 6.2 },
      ],
      100,
    );
    const c = await loginPatient(t, PHONE);
    const profileId = (await c.get('/api/patient/profiles').expect(200)).body[0].id;

    const res = await c.get(`/api/patient/profiles/${profileId}/trends`).expect(200);
    expect(res.body.disclaimer).toBe('المقارنة دي للمتابعة بس ومش تشخيص. اسأل دكتورك.');
    const series = res.body.series.map(
      (s: { code: string; unit: string; points: { value: number }[] }) => [
        s.code,
        s.unit,
        s.points.map((p) => p.value),
      ],
    );
    expect(series).toEqual(
      expect.arrayContaining([
        ['FBS', 'mg/dL', [148, 108]],
        ['FBS', 'mmol/L', [7.4]],
        ['HBA1C', '%', [7.8, 6.2]],
      ]),
    );
    const hba1c = res.body.series.find((s: { code: string }) => s.code === 'HBA1C');
    expect(hba1c).toMatchObject({ refLow: 4, refHigh: 5.6 });
  });

  it('excludes unreleased values from trends', async () => {
    await visit([{ code: 'VITD', value: 20 }], 50);
    const pending = await createSampledBooking(t, {
      branchId,
      phone: PHONE,
      testIds: [testIds.get('VITD')!],
    });
    await chemist
      .put(`/api/admin/bookings/${pending.booking.id}/report/values`, {
        values: [{ testId: testIds.get('VITD'), valueNumeric: 99 }],
      })
      .expect(200);
    const c = await loginPatient(t, PHONE);
    const profileId = (await c.get('/api/patient/profiles').expect(200)).body[0].id;
    const res = await c.get(`/api/patient/profiles/${profileId}/trends`).expect(200);
    expect(res.body.series[0].points.map((p: { value: number }) => p.value)).toEqual([20]);
  });

  it('lists the booking history with results and whether it can still change', async () => {
    await visit([{ code: 'HB', value: 13 }], 30);
    const c = await loginPatient(t, PHONE);
    const res = await c.get('/api/patient/bookings').expect(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0]).toMatchObject({
      status: 'RESULT_READY',
      canChange: false,
      place: 'الفرع الرئيسي',
    });
    expect(res.body[0].result.id).toBeTruthy();
  });

  it('records explicit marketing consent and lets the patient withdraw it', async () => {
    const c = await loginPatient(t, PHONE);
    let consents = await c.get('/api/patient/consents').expect(200);
    expect(consents.body.MARKETING_WHATSAPP.granted).toBe(false);
    expect(consents.body.DATA_PROCESSING.granted).toBe(true);

    await c.put('/api/patient/consents', { type: 'MARKETING_WHATSAPP', granted: true }).expect(200);
    await c
      .put('/api/patient/consents', { type: 'MARKETING_WHATSAPP', granted: false })
      .expect(200);
    consents = await c.get('/api/patient/consents').expect(200);
    expect(consents.body.MARKETING_WHATSAPP.granted).toBe(false);
    // كل قرار متسجل (مش بيتمسح)
    expect(await t.prisma.consent.count({ where: { type: 'MARKETING_WHATSAPP' } })).toBe(2);
    await c.put('/api/patient/consents', { type: 'DATA_PROCESSING', granted: false }).expect(400);
  });

  it('submits a testimonial for admin review with publishing consent', async () => {
    const c = await loginPatient(t, PHONE);
    const res = await c
      .post('/api/patient/testimonials', {
        rating: 5,
        body: 'خدمة ممتازة والنتيجة وصلت بسرعة',
        displayName: 'منى أ.',
        publishConsent: true,
      })
      .expect(201);
    expect(res.body.status).toBe('PENDING');
    expect(
      (await c.get('/api/patient/consents').expect(200)).body.TESTIMONIAL_PUBLISH.granted,
    ).toBe(true);
  });

  it('exports all personal data and audits it', async () => {
    await visit([{ code: 'HB', value: 13 }], 30);
    const c = await loginPatient(t, PHONE);
    const res = await c.get('/api/patient/data-export').expect(200);
    expect(res.headers['content-disposition']).toMatch(/attachment; filename="alraei-data-P-/);
    expect(res.body.account.phone).toBe(PHONE);
    expect(res.body.account.bookings[0].reports[0].values[0]).toMatchObject({
      valueNumeric: 13,
      unit: 'g/dL',
    });
    expect(res.body.account.consents.length).toBeGreaterThan(0);
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|tokenHash|codeHash/);
    expect(await t.prisma.auditLog.count({ where: { action: 'data.export' } })).toBe(1);
  });

  it('files one deletion request for admin review', async () => {
    const c = await loginPatient(t, PHONE);
    const a = await c
      .post('/api/patient/deletion-request', { reason: 'مش محتاج الحساب' })
      .expect(201);
    const b = await c.post('/api/patient/deletion-request', {}).expect(201);
    expect(b.body.id).toBe(a.body.id);
    expect(await t.prisma.dataRequest.count({ where: { type: 'DELETE', status: 'PENDING' } })).toBe(
      1,
    );
  });
});
