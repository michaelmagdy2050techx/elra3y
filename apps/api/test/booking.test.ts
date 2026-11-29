import { addDays, fromZoned, toZoned } from '@alraei/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, type TestApp, type TestClient } from './helpers/app.js';
import { createBookableBranch, loginPatient, seedCatalog } from './helpers/fixtures.js';
import { waitFor } from './helpers/wait.js';

const PHONE = '01055555555';
const E164 = '+201055555555';
const inDays = (n: number, time = '10:00') => fromZoned(addDays(toZoned(new Date()).date, n), time);

describe('Booking', () => {
  let t: TestApp;
  let testIds: Map<string, string>;
  let packageId: (slug: string) => Promise<string>;
  let branchId: string;
  let zoneId: string;

  beforeAll(async () => {
    t = await createTestApp();
    packageId = async (slug) => (await t.prisma.package.findUniqueOrThrow({ where: { slug } })).id;
  });
  beforeEach(async () => {
    await t.reset();
    ({ testIds } = await seedCatalog(t));
    const { branch, zone } = await createBookableBranch(t);
    branchId = branch.id;
    zoneId = zone.id;
  });
  afterAll(() => t.close());

  const bookingBody = (over: Record<string, unknown> = {}) => ({
    items: [
      { type: 'test', id: testIds.get('FBS') },
      { type: 'test', id: testIds.get('URINE') },
    ],
    location: { type: 'BRANCH', branchId },
    slotStart: inDays(3).toISOString(),
    patient: { fullName: 'سارة علي', phone: PHONE, forSelf: true },
    acceptPrivacyPolicy: true,
    otpCode: '123456',
    ...over,
  });

  async function guest(): Promise<TestClient> {
    const c = await t.client();
    await c.post('/api/public/booking/otp', { phone: PHONE }).expect(202);
    return c;
  }

  // ------------------------------------------------------------ المواعيد

  describe('availability', () => {
    it('lists hourly slots and hides full hours', async () => {
      const c = await t.client();
      const date = addDays(toZoned(new Date()).date, 2);
      const url = `/api/public/booking/availability?locationType=BRANCH&locationId=${branchId}&from=${date}&days=1`;
      const before = (await c.get(url).expect(200)).body[0];
      expect(before.slots.map((s: { time: string }) => s.time)).toEqual(
        ['08', '09', '10', '11', '12', '13', '14', '15', '16', '17', '18', '19', '20', '21'].map(
          (h) => `${h}:00`,
        ),
      );
      expect(before.slots[0].startsAt).toBe(fromZoned(date, '08:00').toISOString());

      await t.prisma.slotUsage.create({
        data: { locationKey: `branch:${branchId}`, startsAt: fromZoned(date, '09:00'), booked: 3 },
      });
      const after = (await c.get(url).expect(200)).body[0];
      expect(after.slots.map((s: { time: string }) => s.time)).not.toContain('09:00');
    });

    it('hides past hours, holidays, and days beyond the booking window', async () => {
      const c = await t.client();
      const today = toZoned(new Date()).date;
      const holiday = addDays(today, 1);
      await t.prisma.branchClosure.create({ data: { branchId, date: new Date(holiday) } });
      const days = (
        await c
          .get(
            `/api/public/booking/availability?locationType=BRANCH&locationId=${branchId}&days=14`,
          )
          .expect(200)
      ).body as { date: string; closed: boolean; slots: { startsAt: string }[] }[];

      const earliest = Date.now() + 60 * 60_000;
      expect(days[0]!.slots.every((s) => new Date(s.startsAt).getTime() >= earliest)).toBe(true);
      expect(days.find((d) => d.date === holiday)).toMatchObject({ closed: true, slots: [] });

      const far = await c
        .get(
          `/api/public/booking/availability?locationType=BRANCH&locationId=${branchId}&from=${addDays(today, 30)}`,
        )
        .expect(200);
      expect(far.body).toEqual([]);
    });

    it('uses each zone capacity for home visits', async () => {
      const c = await t.client();
      const date = addDays(toZoned(new Date()).date, 2);
      const res = await c
        .get(
          `/api/public/booking/availability?locationType=HOME&locationId=${zoneId}&from=${date}&days=1`,
        )
        .expect(200);
      expect(res.body[0].slots).toHaveLength(12); // 8 الصبح لـ 8 بالليل
      expect(res.body[0].slots[0].remaining).toBe(1);
    });
  });

  // ------------------------------------------------------------ السعر

  describe('quote', () => {
    it('totals tests, drops tests already inside a selected package, and merges preparation', async () => {
      const c = await t.client();
      const res = await c
        .post('/api/public/booking/quote', {
          items: [
            { type: 'package', id: await packageId('باقة-الجيم') },
            { type: 'test', id: testIds.get('CHOL') },
            { type: 'test', id: testIds.get('URINE') },
          ],
        })
        .expect(200);
      expect(res.body.lines.map((l: { name: string }) => l.name)).toEqual([
        'باقة الجيم',
        'تحليل بول كامل',
      ]);
      expect(res.body.removedDuplicates).toEqual(['كوليسترول كلي']);
      expect(res.body.subtotal).toBe(88800 + 11100);
      expect(res.body.preparation.fastingHours).toBe(12);
      expect(res.body.preparation.instructions.join(' ')).toContain('أول عينة بول');
      expect(res.body).not.toHaveProperty('couponId');
    });

    it('adds the home visit fee and applies coupons to tests only', async () => {
      await t.prisma.coupon.create({ data: { code: 'TEN', type: 'PERCENT', value: 10 } });
      const c = await t.client();
      const res = await c
        .post('/api/public/booking/quote', {
          items: [{ type: 'test', id: testIds.get('VITD') }],
          location: { type: 'HOME', zoneId, address: 'شارع 9، الدور التالت' },
          couponCode: 'ten',
        })
        .expect(200);
      expect(res.body).toMatchObject({
        subtotal: 33300,
        visitFee: 5000,
        discount: 3330,
        total: 33300 - 3330 + 5000,
        coupon: { code: 'TEN', status: 'APPLIED' },
      });
    });

    it('explains why a coupon does not apply', async () => {
      await t.prisma.coupon.create({
        data: { code: 'OLD', type: 'FIXED', value: 1000, expiresAt: new Date(Date.now() - 1000) },
      });
      const c = await t.client();
      const res = await c
        .post('/api/public/booking/quote', {
          items: [{ type: 'test', id: testIds.get('HB') }],
          couponCode: 'OLD',
        })
        .expect(200);
      expect(res.body.coupon).toMatchObject({ status: 'EXPIRED', message: 'كود الخصم ده انتهى' });
      expect(res.body.discount).toBe(0);
    });

    it('rejects inactive items', async () => {
      await t.prisma.labTest.update({
        where: { id: testIds.get('HB')! },
        data: { isActive: false },
      });
      const res = await (
        await t.client()
      )
        .post('/api/public/booking/quote', { items: [{ type: 'test', id: testIds.get('HB') }] })
        .expect(400);
      expect(res.body.error.code).toBe('ITEM_UNAVAILABLE');
    });
  });

  // ------------------------------------------------------------ إنشاء الحجز

  describe('create', () => {
    it('requires phone verification for guests', async () => {
      const c = await t.client();
      const res = await c
        .post('/api/public/booking', bookingBody({ otpCode: undefined }))
        .expect(400);
      expect(res.body.error.code).toBe('OTP_REQUIRED');
      const wrong = await (
        await guest()
      )
        .post('/api/public/booking', bookingBody({ otpCode: '000000' }))
        .expect(400);
      expect(wrong.body.error.code).toBe('OTP_INVALID');
      expect(await t.prisma.booking.count()).toBe(0);
    });

    it('creates the booking, account, consent and signs the patient in', async () => {
      const c = await guest();
      const res = await c.post('/api/public/booking', bookingBody()).expect(201);
      expect(res.body.code).toMatch(/^RS-\d{2}-000001$/);
      expect(res.body.status).toBe('NEW');
      expect(res.body.total).toBe(22200);

      const booking = await t.prisma.booking.findUniqueOrThrow({
        where: { id: res.body.id },
        include: {
          items: true,
          profile: true,
          account: { include: { consents: true } },
          payments: true,
        },
      });
      expect(booking.items.map((i) => i.nameSnapshot).sort()).toEqual([
        'تحليل بول كامل',
        'سكر صائم',
      ]);
      expect(booking.profile).toMatchObject({ fullName: 'سارة علي', relation: 'SELF' });
      expect(booking.account.phone).toBe(E164);
      expect(booking.account.consents[0]).toMatchObject({ type: 'DATA_PROCESSING', granted: true });
      expect(booking.payments[0]).toMatchObject({ provider: 'pay_on_visit', status: 'UNPAID' });
      expect(booking).toMatchObject({ paymentMethod: 'PAY_ON_VISIT', paymentStatus: 'UNPAID' });

      const me = await c.get('/api/auth/patient/me').expect(200);
      expect(me.body.phone).toBe(E164);
    });

    it('sends a WhatsApp confirmation and schedules a reminder with preparation', async () => {
      const c = await guest();
      const slot = inDays(3);
      const res = await c
        .post('/api/public/booking', bookingBody({ slotStart: slot.toISOString() }))
        .expect(201);

      const confirmation = await waitFor(() =>
        t.prisma.messageLog.findFirst({
          where: { templateKey: 'booking_confirmation', status: 'SENT' },
        }),
      );
      expect(confirmation.bookingId).toBe(res.body.id);
      expect(t.outbox.lastTo(E164, 'booking_confirmation')?.text).toContain(res.body.code);

      const reminder = await t.prisma.messageLog.findFirstOrThrow({
        where: { templateKey: 'booking_reminder' },
      });
      expect(reminder.status).toBe('QUEUED');
      expect(reminder.scheduledFor?.getTime()).toBe(slot.getTime() - 24 * 3_600_000);
      const vars = (reminder.variables as { variables: Record<string, string> }).variables;
      expect(vars['preparation']).toContain('صيام 8 ساعة');
      expect(vars['preparation']).toContain('أول عينة بول');
    });

    it('books for a family member without OTP when signed in', async () => {
      const c = await loginPatient(t, PHONE);
      const res = await c
        .post(
          '/api/public/booking',
          bookingBody({
            otpCode: undefined,
            patient: {
              fullName: 'يوسف أحمد',
              phone: PHONE,
              forSelf: false,
              relation: 'CHILD',
              sex: 'MALE',
              birthDate: '2015-02-01',
            },
          }),
        )
        .expect(201);
      const booking = await t.prisma.booking.findUniqueOrThrow({
        where: { id: res.body.id },
        include: { profile: true },
      });
      expect(booking.profile).toMatchObject({
        fullName: 'يوسف أحمد',
        relation: 'CHILD',
        sex: 'MALE',
      });
    });

    it("refuses to book on another account's family profile", async () => {
      const other = await t.prisma.patientAccount.create({
        data: {
          phone: '+201099999999',
          patientCode: 'P-999',
          referralCode: 'R999',
          profiles: { create: { fullName: 'حد تاني', relation: 'SELF' } },
        },
        include: { profiles: true },
      });
      const c = await loginPatient(t, PHONE);
      const res = await c
        .post(
          '/api/public/booking',
          bookingBody({
            otpCode: undefined,
            patient: {
              fullName: 'x x x',
              phone: PHONE,
              forSelf: false,
              profileId: other.profiles[0]!.id,
            },
          }),
        )
        .expect(404);
      expect(res.body.error.code).toBe('PROFILE_NOT_FOUND');
    });

    it('books home visits with the visit fee and address', async () => {
      const c = await guest();
      const res = await c
        .post(
          '/api/public/booking',
          bookingBody({ location: { type: 'HOME', zoneId, address: 'شارع عباس العقاد، عمارة 5' } }),
        )
        .expect(201);
      const b = await t.prisma.booking.findUniqueOrThrow({ where: { id: res.body.id } });
      expect(b).toMatchObject({
        locationType: 'HOME',
        zoneId,
        visitFee: 5000,
        total: 22200 + 5000,
      });
      expect(b.address).toContain('عباس العقاد');
    });

    it('never overbooks the last place, even with simultaneous requests', async () => {
      await t.prisma.branchHours.updateMany({ where: { branchId }, data: { capacityPerHour: 1 } });
      const phones = ['01011110001', '01011110002', '01011110003'];
      const clients = await Promise.all(
        phones.map(async (phone) => {
          const c = await t.client();
          await c.post('/api/public/booking/otp', { phone }).expect(202);
          return { c, phone };
        }),
      );
      const results = await Promise.all(
        clients.map(({ c, phone }) =>
          c.post(
            '/api/public/booking',
            bookingBody({ patient: { fullName: 'مريض تجريبي', phone, forSelf: true } }),
          ),
        ),
      );
      const statuses = results.map((r) => r.status).sort();
      expect(statuses).toEqual([201, 409, 409]);
      expect(await t.prisma.booking.count()).toBe(1);
      const usage = await t.prisma.slotUsage.findFirstOrThrow();
      expect(usage.booked).toBe(1);
    });

    it('rejects a slot that is not offered', async () => {
      const c = await guest();
      const res = await c
        .post('/api/public/booking', bookingBody({ slotStart: inDays(3, '10:30').toISOString() }))
        .expect(409);
      expect(res.body.error.code).toBe('SLOT_UNAVAILABLE');
    });

    it('applies a coupon once and stops at its usage limit', async () => {
      await t.prisma.coupon.create({
        data: { code: 'ONCE', type: 'FIXED', value: 2000, maxUses: 1 },
      });
      const c = await guest();
      const res = await c
        .post('/api/public/booking', bookingBody({ couponCode: 'once' }))
        .expect(201);
      expect(res.body.total).toBe(22200 - 2000);
      expect((await t.prisma.coupon.findUniqueOrThrow({ where: { code: 'ONCE' } })).usedCount).toBe(
        1,
      );

      const c2 = await loginPatient(t, '01066666666');
      const res2 = await c2
        .post('/api/public/booking', bookingBody({ otpCode: undefined, couponCode: 'ONCE' }))
        .expect(400);
      expect(res2.body.error.code).toBe('COUPON_INVALID');
    });
  });

  // ------------------------------------------------------------ الإلغاء وتغيير الميعاد

  describe('cancel and reschedule', () => {
    async function book(slot = inDays(3)) {
      const c = await guest();
      const res = await c
        .post('/api/public/booking', bookingBody({ slotStart: slot.toISOString() }))
        .expect(201);
      return { c, id: res.body.id as string, slot };
    }

    it('cancels, frees the slot and cancels the reminder', async () => {
      const { c, id, slot } = await book();
      const res = await c
        .post(`/api/patient/bookings/${id}/cancel`, { reason: 'ظرف طارئ' })
        .expect(200);
      expect(res.body.status).toBe('CANCELLED');
      expect((await t.prisma.slotUsage.findFirstOrThrow()).booked).toBe(0);
      const reminder = await t.prisma.messageLog.findFirstOrThrow({
        where: { templateKey: 'booking_reminder' },
      });
      expect(reminder.status).toBe('CANCELLED');
      const events = await t.prisma.bookingStatusEvent.findMany({
        where: { bookingId: id },
        orderBy: { at: 'asc' },
      });
      expect(events.map((e) => e.to)).toEqual(['NEW', 'CANCELLED']);
      expect(slot).toBeTruthy();
      await c.post(`/api/patient/bookings/${id}/cancel`, {}).expect(400);
    });

    it('blocks changes inside the cancellation window', async () => {
      const { c, id } = await book();
      // الميعاد بعد ساعتين، والمهلة الافتراضية 6 ساعات
      await t.prisma.booking.update({
        where: { id },
        data: { scheduledAt: new Date(Date.now() + 2 * 3_600_000) },
      });
      const res = await c.post(`/api/patient/bookings/${id}/cancel`, {}).expect(400);
      expect(res.body.error.code).toBe('CANCELLATION_WINDOW_PASSED');
      await c
        .post(`/api/patient/bookings/${id}/reschedule`, { slotStart: inDays(4).toISOString() })
        .expect(400);

      // الأدمن يقدر يكبّر أو يصغّر المهلة
      await t.prisma.setting.create({ data: { key: 'booking.cancellationWindowHours', value: 1 } });
      await c.post(`/api/patient/bookings/${id}/cancel`, {}).expect(200);
    });

    it("does not let a patient touch someone else's booking", async () => {
      const { id } = await book();
      const intruder = await loginPatient(t, '01077777777');
      const res = await intruder.post(`/api/patient/bookings/${id}/cancel`, {}).expect(404);
      expect(res.body.error.code).toBe('BOOKING_NOT_FOUND');
      await intruder
        .post(`/api/patient/bookings/${id}/reschedule`, { slotStart: inDays(4).toISOString() })
        .expect(404);
    });

    it('moves the booking to a new slot and replaces the reminder', async () => {
      const { c, id, slot } = await book();
      const next = inDays(4, '12:00');
      const res = await c
        .post(`/api/patient/bookings/${id}/reschedule`, { slotStart: next.toISOString() })
        .expect(200);
      expect(new Date(res.body.scheduledAt).getTime()).toBe(next.getTime());

      const usage = await t.prisma.slotUsage.findMany({ orderBy: { startsAt: 'asc' } });
      expect(usage.map((u) => [u.startsAt.getTime(), u.booked])).toEqual([
        [slot.getTime(), 0],
        [next.getTime(), 1],
      ]);
      const reminders = await t.prisma.messageLog.findMany({
        where: { templateKey: 'booking_reminder' },
        orderBy: { createdAt: 'asc' },
      });
      expect(reminders.map((r) => r.status)).toEqual(['CANCELLED', 'QUEUED']);
      expect(reminders[1]!.scheduledFor?.getTime()).toBe(next.getTime() - 24 * 3_600_000);
    });
  });
});
