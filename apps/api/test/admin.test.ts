import { addDays, fromZoned, toZoned } from '@alraei/shared';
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

describe('Admin operations', () => {
  let t: TestApp;
  let testIds: Map<string, string>;
  let branchId: string;
  let zoneId: string;
  let reception: TestClient;
  let chemist: TestClient;
  let admin: TestClient;

  beforeAll(async () => {
    t = await createTestApp();
  });
  beforeEach(async () => {
    await t.reset();
    ({ testIds } = await seedCatalog(t));
    const b = await createBookableBranch(t);
    branchId = b.branch.id;
    zoneId = b.zone.id;
    reception = await loginStaff(t, (await createStaff(t, 'RECEPTIONIST', [branchId])).email);
    chemist = await loginStaff(t, (await createStaff(t, 'CHEMIST', [branchId])).email);
    admin = await loginStaff(t, (await createStaff(t, 'ADMIN', [])).email);
  });
  afterAll(() => t.close());

  const today9 = () => fromZoned(toZoned(new Date()).date, '09:00');

  async function homeVisit(status: 'NEW' | 'CONFIRMED' = 'CONFIRMED') {
    const s = await createSampledBooking(t, { branchId, testIds: [testIds.get('CBC')!], status });
    return t.prisma.booking.update({
      where: { id: s.booking.id },
      data: {
        locationType: 'HOME',
        zoneId,
        address: 'شارع النصر، عمارة 3',
        scheduledAt: today9(),
        visitFee: 5000,
      },
    });
  }

  // ------------------------------------------------------------ الرئيسية

  it("shows today's numbers, hiding revenue from reception", async () => {
    const s = await createSampledBooking(t, {
      branchId,
      testIds: [testIds.get('HB')!],
      status: 'CONFIRMED',
    });
    await t.prisma.booking.update({
      where: { id: s.booking.id },
      data: { scheduledAt: today9(), paymentStatus: 'PAID' },
    });
    await homeVisit();
    // نتيجة مستنية الاعتماد من زيارة امبارح (مش من حجوزات النهارده)
    const pending = await createSampledBooking(t, { branchId, testIds: [testIds.get('HB')!] });
    await t.prisma.booking.update({
      where: { id: pending.booking.id },
      data: { scheduledAt: new Date(today9().getTime() - 86_400_000) },
    });
    await chemist
      .put(`/api/admin/bookings/${pending.booking.id}/report/values`, {
        values: [{ testId: testIds.get('HB'), valueNumeric: 13 }],
      })
      .expect(200);

    const res = await admin.get('/api/admin/dashboard').expect(200);
    expect(res.body.stats).toMatchObject({
      bookings: 2,
      homeVisits: 1,
      pendingApproval: 1,
      revenueCollected: 11100,
    });
    expect(res.body.stats.revenueExpected).toBe(11100 + 11100);
    expect(
      res.body.todayBookings.map((b: { locationType: string }) => b.locationType).sort(),
    ).toEqual(['BRANCH', 'HOME']);
    expect(res.body.pendingResults[0].bookingId).toBe(pending.booking.id);
  });

  it('counts results not opened for more than two days', async () => {
    const s = await createSampledBooking(t, { branchId, testIds: [testIds.get('HB')!] });
    await chemist
      .put(`/api/admin/bookings/${s.booking.id}/report/values`, {
        values: [{ testId: testIds.get('HB'), valueNumeric: 13 }],
      })
      .expect(200);
    await chemist.post(`/api/admin/bookings/${s.booking.id}/report/approve`).expect(200);
    await t.prisma.resultReport.updateMany({
      data: { releasedAt: new Date(Date.now() - 3 * 86_400_000) },
    });
    const res = await reception.get('/api/admin/dashboard').expect(200);
    expect(res.body.stats).toMatchObject({
      unopenedResults: 1,
      revenueExpected: null,
      revenueCollected: null,
    });
  });

  it('filters the dashboard by branch within the staff member access', async () => {
    const other = await createBookableBranch(t);
    await reception.get(`/api/admin/dashboard?branchId=${other.branch.id}`).expect(404);
    await admin.get(`/api/admin/dashboard?branchId=${other.branch.id}`).expect(200);
  });

  it('lists the most requested tests including package contents', async () => {
    const pkg = await t.prisma.package.findUniqueOrThrow({ where: { slug: 'باقة-الست' } });
    const s = await createSampledBooking(t, { branchId, testIds: [testIds.get('CBC')!] });
    await t.prisma.bookingItem.create({
      data: {
        bookingId: s.booking.id,
        packageId: pkg.id,
        nameSnapshot: pkg.name,
        priceSnapshot: pkg.price,
      },
    });
    const res = await admin.get('/api/admin/dashboard').expect(200);
    expect(res.body.topTests[0]).toMatchObject({ name: 'صورة دم كاملة', count: 2 });
  });

  // ------------------------------------------------------------ محتاجين متابعة

  async function oldHba1c(phone: string, daysAgo: number, marketing: boolean) {
    const s = await createSampledBooking(t, { branchId, phone, testIds: [testIds.get('HBA1C')!] });
    await t.prisma.booking.update({
      where: { id: s.booking.id },
      data: { scheduledAt: new Date(Date.now() - daysAgo * 86_400_000) },
    });
    await chemist
      .put(`/api/admin/bookings/${s.booking.id}/report/values`, {
        values: [{ testId: testIds.get('HBA1C'), valueNumeric: 6.4 }],
      })
      .expect(200);
    await chemist.post(`/api/admin/bookings/${s.booking.id}/report/approve`).expect(200);
    await t.prisma.consent.create({
      data: {
        accountId: s.account.id,
        type: 'MARKETING_WHATSAPP',
        granted: marketing,
        policyVersion: 'v1',
      },
    });
    return s;
  }

  it('lists patients whose periodic test is overdue and sends a reminder only with marketing consent', async () => {
    const due = await oldHba1c('+201012300001', 100, true);
    const noConsent = await oldHba1c('+201012300002', 120, false);
    await oldHba1c('+201012300003', 30, true); // لسه مجاش ميعاده (كل 90 يوم)

    const list = await reception.get('/api/admin/follow-ups').expect(200);
    expect(list.body.map((f: { accountId: string }) => f.accountId)).toEqual([
      noConsent.account.id,
      due.account.id,
    ]);
    expect(list.body[1]).toMatchObject({
      testName: 'السكر التراكمي',
      daysOverdue: 10,
      marketingConsent: true,
    });

    const refused = await reception
      .post('/api/admin/follow-ups/remind', {
        profileId: noConsent.profile.id,
        testId: testIds.get('HBA1C'),
      })
      .expect(400);
    expect(refused.body.error.code).toBe('NO_MARKETING_CONSENT');

    await reception
      .post('/api/admin/follow-ups/remind', {
        profileId: due.profile.id,
        testId: testIds.get('HBA1C'),
      })
      .expect(202);
    const msg = await waitFor(() =>
      t.prisma.messageLog.findFirst({ where: { templateKey: 'follow_up', status: 'SENT' } }),
    );
    expect(t.outbox.lastTo(due.phone, 'follow_up')?.text).toContain('3 شهور');
    expect(msg.accountId).toBe(due.account.id);

    const again = await reception
      .post('/api/admin/follow-ups/remind', {
        profileId: due.profile.id,
        testId: testIds.get('HBA1C'),
      })
      .expect(400);
    expect(again.body.error.code).toBe('ALREADY_REMINDED');
  });

  it('drops a follow-up once the patient books the test again', async () => {
    const due = await oldHba1c('+201012300001', 100, true);
    const upcoming = await createSampledBooking(t, {
      branchId,
      phone: due.phone,
      testIds: [testIds.get('HBA1C')!],
      status: 'CONFIRMED',
    });
    await t.prisma.booking.update({
      where: { id: upcoming.booking.id },
      data: { scheduledAt: new Date(Date.now() + 86_400_000) },
    });
    expect((await reception.get('/api/admin/follow-ups').expect(200)).body).toEqual([]);
  });

  // ------------------------------------------------------------ الحجوزات

  it('searches bookings by code, name and phone within the date range', async () => {
    const s = await createSampledBooking(t, {
      branchId,
      phone: '+201098765432',
      testIds: [testIds.get('HB')!],
      status: 'NEW',
    });
    await t.prisma.booking.update({ where: { id: s.booking.id }, data: { scheduledAt: today9() } });
    const today = toZoned(new Date()).date;
    for (const q of [s.booking.code.toLowerCase(), 'منى', '01098765432']) {
      const res = await reception
        .get(`/api/admin/bookings?q=${encodeURIComponent(q)}&from=${today}&to=${today}`)
        .expect(200);
      expect(res.body.total).toBe(1);
    }
    const tomorrow = addDays(today, 1);
    expect(
      (await reception.get(`/api/admin/bookings?from=${tomorrow}`).expect(200)).body.total,
    ).toBe(0);
    expect(
      (await reception.get('/api/admin/bookings?locationType=HOME').expect(200)).body.total,
    ).toBe(0);
  });

  it('moves bookings through the workflow and rejects invalid jumps', async () => {
    const s = await createSampledBooking(t, {
      branchId,
      testIds: [testIds.get('HB')!],
      status: 'NEW',
    });
    const id = s.booking.id;
    await reception.post(`/api/admin/bookings/${id}/status`, { to: 'IN_LAB' }).expect(400);
    await reception.post(`/api/admin/bookings/${id}/status`, { to: 'CONFIRMED' }).expect(200);
    await chemist.post(`/api/admin/bookings/${id}/status`, { to: 'SAMPLE_COLLECTED' }).expect(403);
    await reception
      .post(`/api/admin/bookings/${id}/status`, { to: 'SAMPLE_COLLECTED' })
      .expect(200);
    await chemist.post(`/api/admin/bookings/${id}/status`, { to: 'IN_LAB' }).expect(200);
    await reception.post(`/api/admin/bookings/${id}/status`, { to: 'DELIVERED' }).expect(400);
    const detail = await reception.get(`/api/admin/bookings/${id}`).expect(200);
    expect(detail.body.statusEvents.map((e: { to: string }) => e.to)).toEqual([
      'CONFIRMED',
      'SAMPLE_COLLECTED',
      'IN_LAB',
    ]);
  });

  it('lets staff cancel without the patient window', async () => {
    const s = await createSampledBooking(t, {
      branchId,
      testIds: [testIds.get('HB')!],
      status: 'CONFIRMED',
    });
    await t.prisma.booking.update({
      where: { id: s.booking.id },
      data: { scheduledAt: new Date(Date.now() + 3_600_000) },
    });
    const res = await reception
      .post(`/api/admin/bookings/${s.booking.id}/cancel`, { reason: 'طلب المريض بالتليفون' })
      .expect(200);
    expect(res.body.status).toBe('CANCELLED');
  });

  it('assigns only active technicians of the same branch, to home visits', async () => {
    const visit = await homeVisit();
    const tech = await createStaff(t, 'HOME_TECHNICIAN', [branchId]);
    const otherBranch = await createBookableBranch(t);
    const outsider = await createStaff(t, 'HOME_TECHNICIAN', [otherBranch.branch.id]);

    await reception
      .post(`/api/admin/bookings/${visit.id}/technician`, { technicianId: outsider.id })
      .expect(400);
    const res = await reception
      .post(`/api/admin/bookings/${visit.id}/technician`, { technicianId: tech.id })
      .expect(200);
    expect(res.body.technician.id).toBe(tech.id);

    const branchBooking = await createSampledBooking(t, {
      branchId,
      testIds: [testIds.get('HB')!],
      status: 'CONFIRMED',
    });
    await reception
      .post(`/api/admin/bookings/${branchBooking.booking.id}/technician`, { technicianId: tech.id })
      .expect(400);
  });

  it('records payment collection', async () => {
    const s = await createSampledBooking(t, {
      branchId,
      testIds: [testIds.get('HB')!],
      status: 'CONFIRMED',
    });
    await t.prisma.payment.create({
      data: { bookingId: s.booking.id, provider: 'pay_on_visit', amount: 11100, status: 'UNPAID' },
    });
    const res = await reception
      .post(`/api/admin/bookings/${s.booking.id}/payment`, { status: 'PAID' })
      .expect(200);
    expect(res.body.paymentStatus).toBe('PAID');
    expect((await t.prisma.payment.findFirstOrThrow()).status).toBe('PAID');
  });

  // ------------------------------------------------------------ الفني

  it('shows technicians only their visits: name, address and tests, without results or phone', async () => {
    const tech = await createStaff(t, 'HOME_TECHNICIAN', [branchId]);
    const mine = await homeVisit();
    await homeVisit(); // زيارة مش متعينة له
    await t.prisma.booking.update({ where: { id: mine.id }, data: { technicianId: tech.id } });
    const c = await loginStaff(t, tech.email);

    const visits = await c
      .get(`/api/technician/visits?date=${toZoned(new Date()).date}`)
      .expect(200);
    expect(visits.body).toHaveLength(1);
    expect(Object.keys(visits.body[0]).sort()).toEqual(
      [
        'addressNotes',
        'address',
        'code',
        'id',
        'items',
        'profile',
        'scheduledAt',
        'status',
        'zone',
      ].sort(),
    );
    const json = JSON.stringify(visits.body);
    expect(json).not.toMatch(/phone|total|price|report|value/i);

    await c
      .post(`/api/technician/visits/${mine.id}/status`, { to: 'SAMPLE_COLLECTED' })
      .expect(200);
    await c
      .post(`/api/technician/visits/${mine.id}/status`, { to: 'SAMPLE_COLLECTED' })
      .expect(400);

    // ممنوع من باقي لوحة الإدارة
    await c.get('/api/admin/bookings').expect(403);
    await c.get(`/api/admin/bookings/${mine.id}`).expect(403);
    await c.get('/api/admin/dashboard').expect(403);
    await c.get('/api/admin/patients?q=منى').expect(403);
    await c.get(`/api/admin/bookings/${mine.id}/report`).expect(403);
  });

  it("does not let a technician update someone else's visit", async () => {
    const tech = await createStaff(t, 'HOME_TECHNICIAN', [branchId]);
    const visit = await homeVisit();
    const c = await loginStaff(t, tech.email);
    await c
      .post(`/api/technician/visits/${visit.id}/status`, { to: 'SAMPLE_COLLECTED' })
      .expect(404);
  });

  // ------------------------------------------------------------ المرضى

  it('finds patients by phone or code and shows the full file (audited)', async () => {
    const s = await createSampledBooking(t, {
      branchId,
      phone: '+201055500055',
      testIds: [testIds.get('HB')!],
    });
    const byPhone = await reception.get('/api/admin/patients?q=01055500055').expect(200);
    expect(byPhone.body.map((p: { id: string }) => p.id)).toEqual([s.account.id]);
    const byCode = await reception
      .get(`/api/admin/patients?q=${s.account.patientCode}`)
      .expect(200);
    expect(byCode.body).toHaveLength(1);

    const file = await reception.get(`/api/admin/patients/${s.account.id}`).expect(200);
    expect(file.body.bookings).toHaveLength(1);
    expect(file.body.consents).toHaveProperty('MARKETING_WHATSAPP');
    expect(await t.prisma.auditLog.count({ where: { action: 'patient.view' } })).toBe(1);
  });

  it('hides patients of other branches from branch staff', async () => {
    const other = await createBookableBranch(t);
    const s = await createSampledBooking(t, {
      branchId: other.branch.id,
      phone: '+201055500066',
      testIds: [testIds.get('HB')!],
    });
    expect((await reception.get('/api/admin/patients?q=01055500066').expect(200)).body).toEqual([]);
    await reception.get(`/api/admin/patients/${s.account.id}`).expect(404);
    expect((await admin.get('/api/admin/patients?q=01055500066').expect(200)).body).toHaveLength(1);
  });

  // ------------------------------------------------------------ الحذف

  async function patientWithPdfResult() {
    const s = await createSampledBooking(t, {
      branchId,
      phone: '+201077700077',
      testIds: [testIds.get('CBC')!],
    });
    await chemist.agent
      .post(`/api/admin/bookings/${s.booking.id}/report/pdf`)
      .set('x-csrf-token', chemist.csrf)
      .attach('file', PDF, { filename: 'r.pdf', contentType: 'application/pdf' })
      .expect(201);
    await chemist.post(`/api/admin/bookings/${s.booking.id}/report/approve`).expect(200);
    const patient = await loginPatient(t, s.phone);
    await patient.post('/api/patient/deletion-request', { reason: 'مش محتاج' }).expect(201);
    return { ...s, patient };
  }

  it('anonymizes a patient on request, ending their sessions', async () => {
    const s = await patientWithPdfResult();
    const req = await t.prisma.dataRequest.findFirstOrThrow({ where: { type: 'DELETE' } });
    await reception
      .post(`/api/admin/data-requests/${req.id}/complete`, { mode: 'ANONYMIZE' })
      .expect(403);
    await admin
      .post(`/api/admin/data-requests/${req.id}/complete`, { mode: 'ANONYMIZE' })
      .expect(200);

    const account = await t.prisma.patientAccount.findUniqueOrThrow({
      where: { id: s.account.id },
      include: { profiles: true },
    });
    expect(account.phone).toBeNull();
    expect(account.anonymizedAt).toBeTruthy();
    expect(account.profiles[0]).toMatchObject({ fullName: 'مريض محذوف', birthDate: null });
    // ومنها رسايل الـ OTP اللي اتبعتت قبل ما الحساب يتعمل
    const leftover = await t.prisma.messageLog.findMany({ where: { to: s.phone } });
    expect(leftover.map((m) => [m.templateKey, m.status, m.accountId])).toEqual([]);
    expect(await t.prisma.messageLog.count({ where: { to: 'deleted' } })).toBeGreaterThan(0);
    expect(await t.prisma.resultReport.count()).toBe(1); // النتيجة محفوظة من غير بيانات شخصية
    await s.patient.get('/api/auth/patient/me').expect(401);
    expect(
      (await t.prisma.dataRequest.findUniqueOrThrow({ where: { id: req.id } })).deletionMode,
    ).toBe('ANONYMIZE');
  });

  it('hard-deletes a patient with their encrypted files', async () => {
    const s = await patientWithPdfResult();
    await admin
      .post(`/api/admin/patients/${s.account.id}/delete`, { mode: 'HARD_DELETE' })
      .expect(200);
    expect(await t.prisma.patientAccount.count()).toBe(0);
    expect(await t.prisma.booking.count()).toBe(0);
    expect(await t.prisma.resultReport.count()).toBe(0);
    expect(await t.prisma.storedFile.count()).toBe(0);
    expect(await t.prisma.messageLog.count()).toBe(0);
    expect(await t.prisma.auditLog.count({ where: { action: 'patient.hard_delete' } })).toBe(1);
    const req = await t.prisma.dataRequest.findFirstOrThrow({ where: { type: 'DELETE' } });
    expect(req).toMatchObject({
      status: 'COMPLETED',
      deletionMode: 'HARD_DELETE',
      accountId: null,
    });
  });

  // ------------------------------------------------------------ الموظفين والتقييمات

  it('lets admins manage staff and immediately ends sessions on deactivation', async () => {
    const res = await admin
      .post('/api/admin/staff', {
        email: 'New.Tech@Lab.local',
        fullName: 'فني جديد',
        role: 'HOME_TECHNICIAN',
        branchIds: [branchId],
        password: 'Strong-Password-1',
      })
      .expect(201);
    expect(res.body).toMatchObject({ email: 'new.tech@lab.local', role: 'HOME_TECHNICIAN' });
    expect(res.body).not.toHaveProperty('passwordHash');
    await admin
      .post('/api/admin/staff', {
        email: 'x@y.z',
        fullName: 'قصير',
        role: 'ADMIN',
        password: 'short',
      })
      .expect(400);
    await reception
      .post('/api/admin/staff', {
        email: 'a@b.c',
        fullName: 'abc',
        role: 'ADMIN',
        password: 'Strong-Password-1',
      })
      .expect(403);

    const tech = await t.prisma.staffUser.findUniqueOrThrow({
      where: { email: 'new.tech@lab.local' },
    });
    const session = await t.client();
    const login = await session
      .post('/api/auth/staff/login', { email: tech.email, password: 'Strong-Password-1' })
      .expect(200);
    await session
      .post('/api/auth/staff/verify', { challengeId: login.body.challengeId, code: '123456' })
      .expect(200);

    await admin.patch(`/api/admin/staff/${tech.id}`, { isActive: false }).expect(200);
    await session.get('/api/auth/staff/me').expect(401);
    expect(
      await t.prisma.authSession.count({ where: { subjectId: tech.id, revokedAt: null } }),
    ).toBe(0);
  });

  it('prevents admins from locking themselves out', async () => {
    const me = await admin.get('/api/auth/staff/me').expect(200);
    const res = await admin
      .patch(`/api/admin/staff/${me.body.id}`, { isActive: false })
      .expect(400);
    expect(res.body.error.code).toBe('SELF_LOCKOUT');
  });

  it('approves testimonials (admin only)', async () => {
    const patient = await loginPatient(t, '+201088800088');
    const created = await patient
      .post('/api/patient/testimonials', {
        rating: 5,
        body: 'تجربة ممتازة جداً',
        displayName: 'مريض',
        publishConsent: true,
      })
      .expect(201);
    await reception
      .post(`/api/admin/testimonials/${created.body.id}/review`, { status: 'APPROVED' })
      .expect(403);
    await admin
      .post(`/api/admin/testimonials/${created.body.id}/review`, { status: 'APPROVED' })
      .expect(200);
    const pub = await (await t.client()).get('/api/public/testimonials').expect(200);
    expect(pub.body.map((x: { displayName: string }) => x.displayName)).toEqual(['مريض']);
  });
});
