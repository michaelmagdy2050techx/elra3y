import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, type TestApp, type TestClient } from './helpers/app.js';
import { createBranch, createStaff, loginStaff, seedCatalog } from './helpers/fixtures.js';

const newTest = {
  code: 'crp',
  nameAr: 'بروتين سي التفاعلي',
  nameEn: 'C-Reactive Protein',
  turnaroundHours: 12,
  price: 15000,
  defaultUnit: 'mg/L',
};

describe('Admin catalog management', () => {
  let t: TestApp;
  let admin: TestClient;
  let reception: TestClient;
  let chemist: TestClient;
  let testIds: Map<string, string>;

  beforeAll(async () => {
    t = await createTestApp();
  });
  beforeEach(async () => {
    await t.reset();
    ({ testIds } = await seedCatalog(t));
    const b = await createBranch(t);
    admin = await loginStaff(t, (await createStaff(t, 'ADMIN', [])).email);
    reception = await loginStaff(t, (await createStaff(t, 'RECEPTIONIST', [b.id])).email);
    chemist = await loginStaff(t, (await createStaff(t, 'CHEMIST', [b.id])).email);
  });
  afterAll(() => t.close());

  it('lets any staff view the catalog including reference ranges', async () => {
    const res = await reception.get('/api/admin/tests').expect(200);
    expect(res.body).toHaveLength(20);
    expect(res.body.find((x: { code: string }) => x.code === 'HB').referenceRanges).toHaveLength(2);
  });

  it('lets only admins create tests and change prices', async () => {
    await reception.post('/api/admin/tests', newTest).expect(403);
    await chemist.post('/api/admin/tests', newTest).expect(403);

    const res = await admin.post('/api/admin/tests', newTest).expect(201);
    expect(res.body).toMatchObject({ code: 'CRP', slug: 'بروتين-سي-التفاعلي', price: 15000 });

    const id = testIds.get('CBC')!;
    await chemist.agent.patch(`/api/admin/tests/${id}`).send({ price: 1 }).expect(403);
  });

  it('audits price changes with before and after', async () => {
    const id = testIds.get('CBC')!;
    await admin.patch(`/api/admin/tests/${id}`, { price: 12000 }).expect(200);
    const entry = await t.prisma.auditLog.findFirstOrThrow({
      where: { action: 'catalog.test.update' },
    });
    expect(entry.metadata).toMatchObject({ price: { from: 11100, to: 12000 } });
  });

  it('rejects duplicate codes and invalid input', async () => {
    const dup = await admin.post('/api/admin/tests', { ...newTest, code: 'CBC' }).expect(409);
    expect(dup.body.error.code).toBe('CONFLICT');
    const bad = await admin.post('/api/admin/tests', { ...newTest, price: -5 }).expect(400);
    expect(bad.body.error.code).toBe('VALIDATION_ERROR');
    await admin
      .post('/api/admin/tests', { ...newTest, unknownField: 1, price: 'free' })
      .expect(400);
  });

  it('lets chemists and admins manage reference ranges, but not reception', async () => {
    const id = testIds.get('TSH')!;
    const ranges = {
      ranges: [
        { unit: 'mIU/L', low: 0.4, high: 4 },
        { unit: 'mIU/L', ageMinDays: 0, ageMaxDays: 365 * 12, low: 0.7, high: 6 },
      ],
    };
    await reception.agent.put(`/api/admin/tests/${id}/reference-ranges`).send(ranges).expect(403);
    const res = await chemist.put(`/api/admin/tests/${id}/reference-ranges`, ranges).expect(200);
    expect(res.body).toHaveLength(2);

    const invalid = await chemist
      .put(`/api/admin/tests/${id}/reference-ranges`, { ranges: [{ unit: 'x', low: 5, high: 1 }] })
      .expect(400);
    expect(invalid.body.error.message).toContain('الحد الأدنى');
  });

  it('creates and edits packages with their tests', async () => {
    const pkg = await admin
      .post('/api/admin/packages', {
        name: 'باقة القلب',
        price: 50000,
        testIds: [testIds.get('CHOL'), testIds.get('LDL'), testIds.get('CHOL')],
      })
      .expect(201);
    expect(pkg.body.slug).toBe('باقة-القلب');
    expect(pkg.body.items).toHaveLength(2);

    const updated = await admin
      .patch(`/api/admin/packages/${pkg.body.id}`, { testIds: [testIds.get('HDL')] })
      .expect(200);
    expect(updated.body.items.map((i: { testId: string }) => i.testId)).toEqual([
      testIds.get('HDL'),
    ]);

    await admin
      .post('/api/admin/packages', { name: 'غلط', price: 1, testIds: ['does-not-exist'] })
      .expect(400);
    await reception.post('/api/admin/packages', { name: 'x', price: 1, testIds: [] }).expect(403);
  });

  it('manages coupons (admin only) and validates percentages', async () => {
    await admin
      .post('/api/admin/coupons', { code: 'eid', type: 'PERCENT', value: 150 })
      .expect(400);
    const res = await admin
      .post('/api/admin/coupons', { code: 'eid25', type: 'PERCENT', value: 25, maxUses: 50 })
      .expect(201);
    expect(res.body.code).toBe('EID25');
    await admin.patch(`/api/admin/coupons/${res.body.id}`, { isActive: false }).expect(200);
    await reception.get('/api/admin/coupons').expect(403);
  });
});

describe('Admin branches, zones and settings', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
  });
  beforeEach(() => t.reset());
  afterAll(() => t.close());

  const week = {
    hours: [0, 1, 2, 3, 4, 6].map((weekday) => ({
      weekday,
      opensAt: '08:00',
      closesAt: '22:00',
      capacityPerHour: 6,
    })),
  };

  it('lets a branch manager manage only their own branch', async () => {
    const mine = await createBranch(t, 'mine');
    const other = await createBranch(t, 'other');
    const manager = await loginStaff(t, (await createStaff(t, 'BRANCH_MANAGER', [mine.id])).email);

    await manager.put(`/api/admin/branches/${mine.id}/hours`, week).expect(200);
    await manager.put(`/api/admin/branches/${other.id}/hours`, week).expect(404);
    await manager.patch(`/api/admin/branches/${mine.id}`, { address: 'عنوان جديد' }).expect(200);
    await manager.patch(`/api/admin/branches/${mine.id}`, { isActive: false }).expect(403);
    await manager.post('/api/admin/branches', { name: 'فرع جديد', address: 'x x x' }).expect(403);

    const list = await manager.get('/api/admin/branches').expect(200);
    expect(list.body.map((b: { id: string }) => b.id)).toEqual([mine.id]);
    expect(list.body[0].hours).toHaveLength(6);
  });

  it('validates weekly hours', async () => {
    const b = await createBranch(t);
    const admin = await loginStaff(t, (await createStaff(t, 'ADMIN', [])).email);
    const bad = {
      hours: [{ weekday: 1, opensAt: '22:00', closesAt: '08:00', capacityPerHour: 1 }],
    };
    await admin.put(`/api/admin/branches/${b.id}/hours`, bad).expect(400);
    const dup = { hours: [week.hours[0], week.hours[0]] };
    await admin.put(`/api/admin/branches/${b.id}/hours`, dup).expect(400);
  });

  it('adds and removes holidays', async () => {
    const b = await createBranch(t);
    const admin = await loginStaff(t, (await createStaff(t, 'ADMIN', [])).email);
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
    const res = await admin
      .post(`/api/admin/branches/${b.id}/closures`, { date: tomorrow, reason: 'عيد' })
      .expect(201);
    await admin.post(`/api/admin/branches/${b.id}/closures`, { date: tomorrow }).expect(409);
    const list = await admin.get('/api/admin/branches').expect(200);
    expect(list.body[0].closures).toHaveLength(1);
    await admin.agent
      .delete(`/api/admin/branches/${b.id}/closures/${res.body.id}`)
      .set('x-csrf-token', 'x')
      .expect(403); // CSRF لازم
  });

  it('scopes home zones to the manager branch', async () => {
    const mine = await createBranch(t, 'mine');
    const other = await createBranch(t, 'other');
    const manager = await loginStaff(t, (await createStaff(t, 'BRANCH_MANAGER', [mine.id])).email);

    const zone = await manager
      .post('/api/admin/home-zones', { branchId: mine.id, name: 'المعادي', visitFee: 7500 })
      .expect(201);
    await manager
      .post('/api/admin/home-zones', { branchId: other.id, name: 'الزمالك', visitFee: 1 })
      .expect(404);
    const otherZone = await t.prisma.homeZone.create({
      data: { branchId: other.id, name: 'مش بتاعتي', visitFee: 1 },
    });
    await manager.patch(`/api/admin/home-zones/${otherZone.id}`, { visitFee: 0 }).expect(404);
    await manager.put(`/api/admin/home-zones/${zone.body.id}/hours`, week).expect(200);

    const list = await manager.get('/api/admin/home-zones').expect(200);
    expect(list.body.map((z: { name: string }) => z.name)).toEqual(['المعادي']);
  });

  it('lets only admins edit settings, validating every value', async () => {
    const b = await createBranch(t);
    const admin = await loginStaff(t, (await createStaff(t, 'ADMIN', [])).email);
    const manager = await loginStaff(t, (await createStaff(t, 'BRANCH_MANAGER', [b.id])).email);

    await manager.get('/api/admin/settings').expect(403);
    const res = await admin
      .patch('/api/admin/settings', {
        'booking.cancellationWindowHours': 12,
        'contact.whatsapp': '01011112222',
      })
      .expect(200);
    expect(res.body['booking.cancellationWindowHours']).toBe(12);
    expect(res.body['contact.whatsapp']).toBe('+201011112222');

    await admin.patch('/api/admin/settings', { 'booking.cancellationWindowHours': -1 }).expect(400);
    await admin.patch('/api/admin/settings', { 'unknown.key': 1 }).expect(400);

    const pub = await (await t.client()).get('/api/public/settings').expect(200);
    expect(pub.body['booking.cancellationWindowHours']).toBe(12);
    expect(await t.prisma.auditLog.count({ where: { action: 'settings.update' } })).toBe(1);
  });

  it('lets admins edit message templates', async () => {
    const admin = await loginStaff(t, (await createStaff(t, 'ADMIN', [])).email);
    const list = await admin.get('/api/admin/message-templates').expect(200);
    const confirmation = list.body.find((x: { key: string }) => x.key === 'booking_confirmation');
    expect(confirmation.variables).toEqual(['name', 'code', 'date', 'place', 'total']);

    await admin
      .patch('/api/admin/message-templates/booking_confirmation', {
        body: 'أهلاً {{name}}، كودك {{code}}',
      })
      .expect(200);
    await admin.patch('/api/admin/message-templates/nope', { body: 'hello there' }).expect(404);
    const after = await admin.get('/api/admin/message-templates').expect(200);
    expect(after.body.find((x: { key: string }) => x.key === 'booking_confirmation')).toMatchObject(
      {
        body: 'أهلاً {{name}}، كودك {{code}}',
        isDefault: false,
      },
    );
  });
});
