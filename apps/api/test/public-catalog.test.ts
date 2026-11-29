import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, type TestApp, type TestClient } from './helpers/app.js';
import { createBranch, seedCatalog } from './helpers/fixtures.js';

describe('Public catalog', () => {
  let t: TestApp;
  let c: TestClient;
  let testIds: Map<string, string>;

  beforeAll(async () => {
    t = await createTestApp();
    await t.reset();
    ({ testIds } = await seedCatalog(t));
    c = await t.client();
  });
  afterAll(() => t.close());

  const search = async (q: string) =>
    (await c.get(`/api/public/tests?q=${encodeURIComponent(q)}`).expect(200)).body as {
      tests: { code: string; price: number; fastingHours: number; preparation: string }[];
      packages: { slug: string }[];
    };

  it('finds tests by Arabic name with spelling variations', async () => {
    expect((await search('صوره دم')).tests.map((x) => x.code)).toEqual(['CBC']);
    expect((await search('انزيم')).tests.map((x) => x.code).sort()).toEqual(['ALT', 'AST']);
    const sugar = await search('سكر');
    expect(sugar.tests.map((x) => x.code)).toEqual(
      expect.arrayContaining(['HBA1C', 'FBS', 'PPBS']),
    );
  });

  it('finds tests by English name or code', async () => {
    expect((await search('hba1c')).tests[0]?.code).toBe('HBA1C');
    expect((await search('vitamin d')).tests[0]?.code).toBe('VITD');
  });

  it('returns price and preparation (fasting) for each result', async () => {
    const [fbs] = (await search('سكر صائم')).tests;
    expect(fbs).toMatchObject({ code: 'FBS', price: 11100, fastingHours: 8 });
    expect(fbs!.preparation).toContain('صيام');
  });

  it('also matches packages', async () => {
    expect((await search('جيم')).packages.map((p) => p.slug)).toEqual(['باقة-الجيم']);
  });

  it('hides inactive tests everywhere', async () => {
    await t.prisma.labTest.update({
      where: { id: testIds.get('PPBS')! },
      data: { isActive: false },
    });
    expect((await search('سكر فاطر')).tests).toEqual([]);
    await c.get(`/api/public/tests/${encodeURIComponent('سكر-فاطر')}`).expect(404);
    await t.prisma.labTest.update({
      where: { id: testIds.get('PPBS')! },
      data: { isActive: true },
    });
  });

  it('serves a test page by its Arabic slug, with the packages that include it', async () => {
    const res = await c.get(`/api/public/tests/${encodeURIComponent('فيتامين-د')}`).expect(200);
    expect(res.body).toMatchObject({ code: 'VITD', nameAr: 'فيتامين د', turnaroundHours: 48 });
    expect(res.body.packages.map((p: { slug: string }) => p.slug).sort()).toEqual(
      ['باقة-الجيم', 'باقة-الست', 'باقة-بابا-وماما', 'مخنوق-ومش-عارف-ليه'].sort(),
    );
    expect(res.body).not.toHaveProperty('referenceRanges');
  });

  it('lists packages with their tests, savings, and longest fasting', async () => {
    const res = await c.get('/api/public/packages').expect(200);
    expect(res.body.map((p: { name: string }) => p.name)).toEqual([
      'مخنوق ومش عارف ليه',
      'باقة الجيم',
      'باقة الست',
      'باقة بابا وماما',
    ]);
    const parents = res.body[3];
    expect(parents.tests).toHaveLength(10);
    expect(parents.fastingHours).toBe(12);
    expect(parents.testsTotal).toBeGreaterThan(parents.price);
    expect(parents.savings).toBe(parents.testsTotal - parents.price);
  });

  it('serves a package page with its description', async () => {
    const res = await c.get(`/api/public/packages/${encodeURIComponent('باقة-الست')}`).expect(200);
    expect(res.body.description).toContain('الأنيميا');
  });

  it('lists categories that have active tests', async () => {
    const res = await c.get('/api/public/categories').expect(200);
    expect(res.body[0]).toEqual({ slug: 'blood', name: 'صورة الدم', testCount: 2 });
  });

  it('provides sitemap data', async () => {
    const res = await c.get('/api/public/sitemap').expect(200);
    expect(res.body.tests).toHaveLength(20);
    expect(res.body.packages).toHaveLength(4);
  });

  it('serves public settings with defaults and hides internal ones', async () => {
    const res = await c.get('/api/public/settings').expect(200);
    expect(res.body['booking.cancellationWindowHours']).toBe(6);
    expect(res.body).not.toHaveProperty('results.linkValidityDays');
  });

  it('lists active branches and home zones', async () => {
    const b = await createBranch(t, 'pub');
    await t.prisma.homeZone.create({ data: { branchId: b.id, name: 'مدينة نصر', visitFee: 5000 } });
    await t.prisma.homeZone.create({
      data: { branchId: b.id, name: 'مقفولة', visitFee: 5000, isActive: false },
    });
    const zones = await c.get('/api/public/home-zones').expect(200);
    expect(zones.body.map((z: { name: string }) => z.name)).toEqual(['مدينة نصر']);
    const branches = await c.get('/api/public/branches').expect(200);
    expect(branches.body[0]).toMatchObject({ slug: 'pub', hours: [] });
  });

  it('rate limits search', async () => {
    await t.redis.flushdb();
    for (let i = 0; i < 60; i++) await c.get('/api/public/tests?q=x').expect(200);
    const res = await c.get('/api/public/tests?q=x').expect(429);
    expect(res.body.error.code).toBe('RATE_LIMITED');
    await t.redis.flushdb();
  });

  it('validates search input', async () => {
    await c.get(`/api/public/tests?q=${'x'.repeat(61)}`).expect(400);
    await c.get('/api/public/tests?limit=999').expect(400);
  });
});

describe('Public testimonials', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
    await t.reset();
  });
  afterAll(() => t.close());

  it('shows only approved testimonials whose author consented to publishing', async () => {
    const mk = (phone: string, code: string) =>
      t.prisma.patientAccount.create({ data: { phone, patientCode: code, referralCode: code } });
    const consented = await mk('+201000000011', 'P-1');
    const withdrew = await mk('+201000000012', 'P-2');
    const never = await mk('+201000000013', 'P-3');

    await t.prisma.consent.createMany({
      data: [
        {
          accountId: consented.id,
          type: 'TESTIMONIAL_PUBLISH',
          granted: true,
          policyVersion: 'v1',
        },
        {
          accountId: withdrew.id,
          type: 'TESTIMONIAL_PUBLISH',
          granted: true,
          policyVersion: 'v1',
          at: new Date(Date.now() - 60_000),
        },
        {
          accountId: withdrew.id,
          type: 'TESTIMONIAL_PUBLISH',
          granted: false,
          policyVersion: 'v1',
        },
      ],
    });
    await t.prisma.testimonial.createMany({
      data: [
        { accountId: consented.id, displayName: 'موافق', rating: 5, body: 'a', status: 'APPROVED' },
        {
          accountId: withdrew.id,
          displayName: 'سحب موافقته',
          rating: 5,
          body: 'b',
          status: 'APPROVED',
        },
        { accountId: never.id, displayName: 'مش موافق', rating: 5, body: 'c', status: 'APPROVED' },
        { accountId: consented.id, displayName: 'مستني', rating: 5, body: 'd', status: 'PENDING' },
      ],
    });

    const res = await (await t.client()).get('/api/public/testimonials').expect(200);
    expect(res.body.map((x: { displayName: string }) => x.displayName)).toEqual(['موافق']);
    expect(res.body[0]).not.toHaveProperty('accountId');
  });
});
