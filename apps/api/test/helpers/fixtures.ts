import { egpToPiasters } from '@alraei/shared';
import { hash } from 'argon2';
import { categories, packages, tests } from '../../prisma/seed-data.js';
import type { StaffRole } from '../../src/generated/prisma/client.js';
import type { TestApp } from './app.js';
import type { TestClient } from './app.js';

export const STAFF_PASSWORD = 'Correct-Horse-Battery-1';
let passwordHash: string | null = null;

export async function createBranch(t: TestApp, slug = 'main') {
  return t.prisma.branch.create({
    data: { name: `فرع ${slug}`, slug, address: 'عنوان', phones: [] },
  });
}

export async function createStaff(
  t: TestApp,
  role: StaffRole,
  branchIds: string[],
  overrides: { email?: string; isActive?: boolean; phone?: string } = {},
) {
  passwordHash ??= await hash(STAFF_PASSWORD);
  return t.prisma.staffUser.create({
    data: {
      email:
        overrides.email ??
        `${role.toLowerCase()}-${Math.random().toString(36).slice(2, 8)}@test.local`,
      passwordHash,
      fullName: role,
      role,
      phone: overrides.phone ?? null,
      isActive: overrides.isActive ?? true,
      branches: { create: branchIds.map((branchId) => ({ branchId })) },
    },
  });
}

/** بيدخل كمريض (بالـ OTP الثابت) وبيرجع العميل بالكوكيز */
export async function loginPatient(t: TestApp, phone = '01012345678'): Promise<TestClient> {
  const c = await t.client();
  await c.post('/api/auth/patient/otp', { phone }).expect(202);
  await c
    .post('/api/auth/patient/verify', { phone, code: '123456', acceptPrivacyPolicy: true })
    .expect(200);
  return c;
}

export async function loginStaff(t: TestApp, email: string): Promise<TestClient> {
  const c = await t.client();
  const res = await c
    .post('/api/auth/staff/login', { email, password: STAFF_PASSWORD })
    .expect(200);
  await c
    .post('/api/auth/staff/verify', {
      challengeId: (res.body as { challengeId: string }).challengeId,
      code: '123456',
    })
    .expect(200);
  return c;
}

/** الكتالوج الحقيقي من الـ seed (20 تحليل و4 باقات) */
export async function seedCatalog(t: TestApp) {
  const catIds = new Map<string, string>();
  for (const c of categories) {
    catIds.set(c.slug, (await t.prisma.testCategory.create({ data: c })).id);
  }
  const testIds = new Map<string, string>();
  for (const x of tests) {
    const row = await t.prisma.labTest.create({
      data: {
        code: x.code,
        slug: x.slug,
        nameAr: x.nameAr,
        nameEn: x.nameEn,
        description: x.description,
        preparation: x.preparation,
        fastingHours: x.fastingHours,
        turnaroundHours: x.turnaroundHours,
        price: egpToPiasters(x.priceEgp),
        resultType: x.resultType,
        defaultUnit: x.unit ?? null,
        retestIntervalDays: x.retestIntervalDays ?? null,
        categoryId: catIds.get(x.category) ?? null,
        referenceRanges: {
          create: x.ranges.map((r) => ({
            unit: r.unit,
            sex: r.sex ?? null,
            low: r.low ?? null,
            high: r.high ?? null,
          })),
        },
      },
    });
    testIds.set(x.code, row.id);
  }
  for (const p of packages) {
    await t.prisma.package.create({
      data: {
        slug: p.slug,
        name: p.name,
        tagline: p.tagline,
        description: p.description,
        price: egpToPiasters(p.priceEgp),
        order: p.order,
        items: { create: p.tests.map((code) => ({ testId: testIds.get(code)! })) },
      },
    });
  }
  return { testIds };
}

/** فرع شغال كل يوم من 8 الصبح لـ 10 بالليل، ومنطقة سحب منزلي تابعة له */
export async function createBookableBranch(t: TestApp, capacityPerHour = 3) {
  const days = [0, 1, 2, 3, 4, 5, 6];
  const branch = await t.prisma.branch.create({
    data: {
      name: 'الفرع الرئيسي',
      slug: `main-${Math.random().toString(36).slice(2, 7)}`,
      address: 'عنوان',
      phones: [],
      hours: {
        create: days.map((weekday) => ({
          weekday,
          opensAt: '08:00',
          closesAt: '22:00',
          capacityPerHour,
        })),
      },
    },
  });
  const zone = await t.prisma.homeZone.create({
    data: {
      branchId: branch.id,
      name: 'مدينة نصر',
      visitFee: 5000,
      hours: {
        create: days.map((weekday) => ({
          weekday,
          opensAt: '08:00',
          closesAt: '20:00',
          capacityPerHour: 1,
        })),
      },
    },
  });
  return { branch, zone };
}

/** حجز جاهز لإدخال النتيجة (العينة اتسحبت) */
export async function createSampledBooking(
  t: TestApp,
  opts: {
    branchId: string;
    testIds: string[];
    phone?: string;
    sex?: 'MALE' | 'FEMALE';
    birthDate?: string;
    status?: 'NEW' | 'CONFIRMED' | 'SAMPLE_COLLECTED' | 'IN_LAB';
  },
) {
  const phone = opts.phone ?? `+2010${Math.floor(10_000_000 + Math.random() * 89_999_999)}`;
  const account =
    (await t.prisma.patientAccount.findUnique({ where: { phone }, include: { profiles: true } })) ??
    (await t.prisma.patientAccount.create({
      data: {
        phone,
        patientCode: `P-${phone.slice(-6)}`,
        referralCode: phone.slice(-8),
        profiles: {
          create: {
            fullName: 'منى أحمد',
            relation: 'SELF',
            sex: opts.sex ?? 'FEMALE',
            birthDate: new Date(opts.birthDate ?? '1985-05-05'),
          },
        },
      },
      include: { profiles: true },
    }));
  const tests = await t.prisma.labTest.findMany({ where: { id: { in: opts.testIds } } });
  const booking = await t.prisma.booking.create({
    data: {
      code: `RS-26-${String(Math.floor(Math.random() * 999_999)).padStart(6, '0')}`,
      accountId: account.id,
      profileId: account.profiles[0]!.id,
      branchId: opts.branchId,
      locationType: 'BRANCH',
      scheduledAt: new Date(Date.now() - 3_600_000),
      status: opts.status ?? 'SAMPLE_COLLECTED',
      subtotal: tests.reduce((s, x) => s + x.price, 0),
      total: tests.reduce((s, x) => s + x.price, 0),
      items: {
        create: tests.map((x) => ({
          testId: x.id,
          nameSnapshot: x.nameAr,
          priceSnapshot: x.price,
        })),
      },
    },
  });
  return { account, profile: account.profiles[0]!, booking, phone };
}
