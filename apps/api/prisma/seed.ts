/**
 * Seed بيانات التطوير: pnpm db:seed
 * لإعادة البناء من الأول: pnpm db:reset (بيمسح قاعدة البيانات المحلية ويعمل seed تاني)
 */
import { randomBytes } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import { ageInDays, computeNumericFlag, egpToPiasters, pickReferenceRange } from '@alraei/shared';
import { hash } from 'argon2';
import { config } from 'dotenv';
import {
  PrismaClient,
  type HomeZone,
  type LabTest,
  type PatientProfile,
  type ReferenceRange,
  type Sex,
  type StaffRole,
} from '../src/generated/prisma/client.js';
import { categories, messageTemplates, packages, settings, tests } from './seed-data.js';

config({ path: new URL('../../../.env', import.meta.url).pathname, quiet: true });

if (process.env['NODE_ENV'] === 'production') {
  console.error('Refusing to seed demo data in production.');
  process.exit(1);
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env['DATABASE_URL'] }),
});

type TestWithRanges = LabTest & { referenceRanges: ReferenceRange[] };

const DAY = 86_400_000;
const now = new Date();

/** ميعاد الساعة 9 الصبح بتوقيت القاهرة (UTC+2) من n يوم فات */
function daysAgoAt9(days: number): Date {
  const d = new Date(now.getTime() - days * DAY);
  d.setUTCHours(7, 0, 0, 0);
  return d;
}

const sequences = new Map<string, number>();
function nextBookingCode(at: Date): string {
  const yy = at.getUTCFullYear() % 100;
  const key = String(at.getUTCFullYear());
  const n = (sequences.get(key) ?? 0) + 1;
  sequences.set(key, n);
  return `RS-${yy}-${String(n).padStart(6, '0')}`;
}

function referralCode(): string {
  return randomBytes(4).toString('hex').toUpperCase();
}

async function main(): Promise<void> {
  if (await prisma.branch.count()) {
    console.log('Database already seeded. Run `pnpm db:reset` to start fresh.');
    return;
  }

  // ---------------------------------------------------------------- الفرع والمناطق
  const branch = await prisma.branch.create({
    data: {
      name: 'الفرع الرئيسي',
      slug: 'الفرع-الرئيسي',
      address: 'عنوان تجريبي: يتعدل من لوحة التحكم',
      phones: ['01000000000'],
      hours: {
        create: [0, 1, 2, 3, 4, 5, 6].map((weekday) =>
          weekday === 5
            ? { weekday, opensAt: '14:00', closesAt: '22:00', capacityPerHour: 4 }
            : { weekday, opensAt: '08:00', closesAt: '22:00', capacityPerHour: 6 },
        ),
      },
    },
  });

  const zoneDefs = [
    { name: 'مدينة نصر', fee: 50 },
    { name: 'مصر الجديدة', fee: 75 },
    { name: 'التجمع الخامس', fee: 100 },
  ];
  const zones: HomeZone[] = [];
  for (const z of zoneDefs) {
    zones.push(
      await prisma.homeZone.create({
        data: {
          branchId: branch.id,
          name: z.name,
          visitFee: egpToPiasters(z.fee),
          hours: {
            create: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
              weekday,
              opensAt: '08:00',
              closesAt: '20:00',
              capacityPerHour: 3,
            })),
          },
        },
      }),
    );
  }

  // ---------------------------------------------------------------- الكتالوج
  const categoryIds = new Map<string, string>();
  for (const c of categories) {
    const created = await prisma.testCategory.create({ data: c });
    categoryIds.set(c.slug, created.id);
  }

  const testsByCode = new Map<string, TestWithRanges>();
  for (const t of tests) {
    const created = await prisma.labTest.create({
      data: {
        code: t.code,
        slug: t.slug,
        nameAr: t.nameAr,
        nameEn: t.nameEn,
        description: t.description,
        preparation: t.preparation,
        fastingHours: t.fastingHours,
        turnaroundHours: t.turnaroundHours,
        price: egpToPiasters(t.priceEgp),
        resultType: t.resultType,
        defaultUnit: t.unit ?? null,
        retestIntervalDays: t.retestIntervalDays ?? null,
        categoryId: categoryIds.get(t.category) ?? null,
        referenceRanges: {
          create: t.ranges.map((r) => ({
            unit: r.unit,
            sex: r.sex ?? null,
            low: r.low ?? null,
            high: r.high ?? null,
            text: r.text ?? null,
          })),
        },
      },
      include: { referenceRanges: true },
    });
    testsByCode.set(t.code, created);
  }
  const test = (code: string): TestWithRanges => {
    const t = testsByCode.get(code);
    if (!t) throw new Error(`Unknown test ${code}`);
    return t;
  };

  for (const p of packages) {
    await prisma.package.create({
      data: {
        slug: p.slug,
        name: p.name,
        tagline: p.tagline,
        description: p.description,
        price: egpToPiasters(p.priceEgp),
        order: p.order,
        items: { create: p.tests.map((code) => ({ testId: test(code).id })) },
      },
    });
  }

  await prisma.coupon.create({
    data: {
      code: 'WELCOME10',
      type: 'PERCENT',
      value: 10,
      maxUses: 100,
      expiresAt: new Date(now.getTime() + 180 * DAY),
    },
  });

  for (const t of messageTemplates) {
    await prisma.messageTemplate.create({ data: { ...t, locale: 'ar' } });
  }
  for (const [key, value] of Object.entries(settings)) {
    await prisma.setting.create({ data: { key, value: value as never } });
  }

  // ---------------------------------------------------------------- الموظفين
  let password = process.env['SEED_STAFF_PASSWORD'];
  const generated = !password;
  if (!password) password = randomBytes(9).toString('base64url');
  const passwordHash = await hash(password);

  const staffDefs: { email: string; fullName: string; role: StaffRole }[] = [
    { email: 'admin@alraei.local', fullName: 'أدمن النظام', role: 'ADMIN' },
    { email: 'manager@alraei.local', fullName: 'مدير الفرع', role: 'BRANCH_MANAGER' },
    { email: 'reception@alraei.local', fullName: 'موظف الاستقبال', role: 'RECEPTIONIST' },
    { email: 'chemist@alraei.local', fullName: 'د. الكيميائي', role: 'CHEMIST' },
    { email: 'tech@alraei.local', fullName: 'فني السحب المنزلي', role: 'HOME_TECHNICIAN' },
  ];
  const staff = new Map<StaffRole, string>();
  for (const s of staffDefs) {
    const created = await prisma.staffUser.create({
      data: { ...s, passwordHash, branches: { create: { branchId: branch.id } } },
    });
    staff.set(s.role, created.id);
  }
  const chemistId = staff.get('CHEMIST')!;
  const technicianId = staff.get('HOME_TECHNICIAN')!;
  const receptionId = staff.get('RECEPTIONIST')!;

  // ---------------------------------------------------------------- المرضى والنتايج
  let patientSeq = 0;
  async function createAccount(
    phone: string,
    self: { fullName: string; sex: Sex; birthDate: string },
    marketing: boolean,
  ) {
    patientSeq += 1;
    const account = await prisma.patientAccount.create({
      data: {
        phone,
        patientCode: `P-${String(patientSeq).padStart(6, '0')}`,
        referralCode: referralCode(),
        profiles: {
          create: {
            fullName: self.fullName,
            relation: 'SELF',
            sex: self.sex,
            birthDate: new Date(self.birthDate),
          },
        },
        consents: {
          create: [
            { type: 'DATA_PROCESSING', granted: true, policyVersion: '2026-11-v1' },
            { type: 'MARKETING_WHATSAPP', granted: marketing, policyVersion: '2026-11-v1' },
          ],
        },
      },
      include: { profiles: true },
    });
    return { account, self: account.profiles[0]! };
  }

  /** قيمة رقم، أو [رقم، وحدة] لو الوحدة غير الافتراضية */
  type V = number | [number, string];

  async function createVisit(
    accountId: string,
    profile: PatientProfile,
    daysAgo: number,
    values: Record<string, V>,
    opts: { home?: boolean } = {},
  ): Promise<void> {
    const scheduledAt = daysAgoAt9(daysAgo);
    const codes = Object.keys(values);
    const subtotal = codes.reduce((sum, c) => sum + test(c).price, 0);
    const zone = opts.home ? zones[0]! : null;
    const visitFee = zone?.visitFee ?? 0;
    const releasedAt = new Date(scheduledAt.getTime() + DAY);

    const booking = await prisma.booking.create({
      data: {
        code: nextBookingCode(scheduledAt),
        accountId,
        profileId: profile.id,
        branchId: branch.id,
        locationType: zone ? 'HOME' : 'BRANCH',
        zoneId: zone?.id ?? null,
        address: zone ? 'عنوان تجريبي' : null,
        scheduledAt,
        status: 'DELIVERED',
        subtotal,
        visitFee,
        total: subtotal + visitFee,
        paymentStatus: 'PAID',
        technicianId: zone ? technicianId : null,
        createdAt: new Date(scheduledAt.getTime() - 2 * DAY),
        items: {
          create: codes.map((c) => ({
            testId: test(c).id,
            nameSnapshot: test(c).nameAr,
            priceSnapshot: test(c).price,
          })),
        },
        statusEvents: {
          create: [
            { to: 'NEW', actorType: 'PATIENT', at: new Date(scheduledAt.getTime() - 2 * DAY) },
            { from: 'NEW', to: 'CONFIRMED', actorType: 'STAFF', staffId: receptionId },
            { from: 'CONFIRMED', to: 'SAMPLE_COLLECTED', actorType: 'STAFF', at: scheduledAt },
            { from: 'SAMPLE_COLLECTED', to: 'IN_LAB', actorType: 'STAFF', at: scheduledAt },
            {
              from: 'IN_LAB',
              to: 'RESULT_READY',
              actorType: 'STAFF',
              staffId: chemistId,
              at: releasedAt,
            },
            { from: 'RESULT_READY', to: 'DELIVERED', actorType: 'SYSTEM', at: releasedAt },
          ],
        },
      },
    });

    const facts = { sex: profile.sex, ageDays: ageInDays(profile.birthDate, scheduledAt) };
    await prisma.resultReport.create({
      data: {
        bookingId: booking.id,
        profileId: profile.id,
        status: 'RELEASED',
        enteredById: chemistId,
        approvedById: chemistId,
        approvedAt: releasedAt,
        releasedAt,
        firstViewedAt: new Date(releasedAt.getTime() + 3_600_000),
        values: {
          create: codes.map((c) => {
            const t = test(c);
            const raw = values[c]!;
            const [value, unit] = Array.isArray(raw) ? raw : [raw, t.defaultUnit ?? ''];
            const range = pickReferenceRange(t.referenceRanges, unit, facts);
            return {
              profileId: profile.id,
              testId: t.id,
              valueNumeric: value,
              unit,
              refLow: range?.low ?? null,
              refHigh: range?.high ?? null,
              flag: computeNumericFlag(value, range?.low ?? null, range?.high ?? null),
              measuredAt: scheduledAt,
            };
          }),
        },
      },
    });
  }

  // 1) أحمد: سكر بيتحسن مع العلاج + زيارة بوحدة mmol/L (عشان نتأكد إن الرسم مش بيخلط الوحدات)
  const ahmed = await createAccount(
    '+201000000001',
    { fullName: 'أحمد محمود', sex: 'MALE', birthDate: '1975-04-12' },
    true,
  );
  await createVisit(ahmed.account.id, ahmed.self, 360, {
    HBA1C: 7.8,
    FBS: 148,
    CHOL: 242,
    TG: 190,
  });
  await createVisit(ahmed.account.id, ahmed.self, 270, { HBA1C: 7.2, FBS: [7.4, 'mmol/L'] });
  await createVisit(ahmed.account.id, ahmed.self, 180, {
    HBA1C: 6.7,
    FBS: 121,
    CHOL: 221,
    TG: 168,
  });
  await createVisit(ahmed.account.id, ahmed.self, 90, { HBA1C: 6.2, FBS: 108 }, { home: true });
  await createVisit(ahmed.account.id, ahmed.self, 10, { HBA1C: 5.9, FBS: 97, CHOL: 196, TG: 142 });

  const mona = await prisma.patientProfile.create({
    data: {
      accountId: ahmed.account.id,
      fullName: 'منى أحمد',
      relation: 'SPOUSE',
      sex: 'FEMALE',
      birthDate: new Date('1980-09-03'),
    },
  });
  await createVisit(ahmed.account.id, mona, 300, { VITD: 14, FERR: 9, HB: 10.9 });
  await createVisit(ahmed.account.id, mona, 150, { VITD: 23, FERR: 18, HB: 11.8 });
  await createVisit(ahmed.account.id, mona, 20, { VITD: 34, FERR: 31, HB: 12.6 });

  // 2) سارة: أنيميا ونقص فيتامين د
  const sara = await createAccount(
    '+201000000002',
    { fullName: 'سارة علي', sex: 'FEMALE', birthDate: '1992-01-25' },
    false,
  );
  await createVisit(sara.account.id, sara.self, 240, { VITD: 12, FERR: 8, HB: 10.4, B12: 180 });
  await createVisit(sara.account.id, sara.self, 150, { VITD: 19, FERR: 14, HB: 11.3, B12: 260 });
  await createVisit(sara.account.id, sara.self, 60, { VITD: 28, FERR: 24, HB: 12.1, B12: 410 });

  // 3) محمد: بيتمرن، إنزيمات الكبد طلعت ونزلت
  const mohamed = await createAccount(
    '+201000000003',
    { fullName: 'محمد حسن', sex: 'MALE', birthDate: '1988-07-08' },
    true,
  );
  await createVisit(mohamed.account.id, mohamed.self, 330, {
    CREAT: 1.05,
    ALT: 31,
    AST: 28,
    CHOL: 185,
  });
  await createVisit(mohamed.account.id, mohamed.self, 200, {
    CREAT: 1.21,
    ALT: 64,
    AST: 52,
    CHOL: 178,
  });
  await createVisit(mohamed.account.id, mohamed.self, 100, {
    CREAT: 1.18,
    ALT: 47,
    AST: 38,
    CHOL: 181,
  });
  await createVisit(mohamed.account.id, mohamed.self, 15, {
    CREAT: 1.12,
    ALT: 33,
    AST: 29,
    CHOL: 176,
  });

  // 4) ليلى: الغدة الدرقية بتتظبط
  const laila = await createAccount(
    '+201000000004',
    { fullName: 'ليلى إبراهيم', sex: 'FEMALE', birthDate: '1960-11-30' },
    false,
  );
  await createVisit(laila.account.id, laila.self, 365, { TSH: 6.4, FT4: 0.7, CHOL: 228 });
  await createVisit(laila.account.id, laila.self, 250, { TSH: 5.1, FT4: 0.85 });
  await createVisit(laila.account.id, laila.self, 130, { TSH: 3.4, FT4: 1.1, CHOL: 210 });
  // آخر TSH من 130 يوم، وفترة إعادته 180 يوم: هتظهر في "محتاجين متابعة" قريب

  // 5) يوسف: كوليسترول عالي
  const youssef = await createAccount(
    '+201000000005',
    { fullName: 'يوسف سمير', sex: 'MALE', birthDate: '1999-03-17' },
    true,
  );
  await createVisit(youssef.account.id, youssef.self, 280, {
    CHOL: 236,
    LDL: 158,
    HDL: 38,
    VITD: 17,
  });
  await createVisit(youssef.account.id, youssef.self, 120, {
    CHOL: 214,
    LDL: 131,
    HDL: 42,
    VITD: 26,
  });
  await createVisit(youssef.account.id, youssef.self, 30, {
    CHOL: 199,
    LDL: 112,
    HDL: 45,
    VITD: 33,
  });

  // ---------------------------------------------------------------- حجوزات جارية (للوحة التحكم)
  const tomorrow = new Date(now.getTime() + DAY);
  tomorrow.setUTCHours(8, 0, 0, 0);
  const upcoming = [
    { acc: sara, codes: ['CBC', 'FERR'], status: 'CONFIRMED' as const, at: tomorrow },
    { acc: laila, codes: ['TSH', 'FT4'], status: 'NEW' as const, at: tomorrow, home: true },
  ];
  for (const u of upcoming) {
    const subtotal = u.codes.reduce((s, c) => s + test(c).price, 0);
    const zone = u.home ? zones[1]! : null;
    await prisma.booking.create({
      data: {
        code: nextBookingCode(u.at),
        accountId: u.acc.account.id,
        profileId: u.acc.self.id,
        branchId: branch.id,
        locationType: zone ? 'HOME' : 'BRANCH',
        zoneId: zone?.id ?? null,
        address: zone ? 'عنوان تجريبي، الدور التالت' : null,
        scheduledAt: u.at,
        status: u.status,
        subtotal,
        visitFee: zone?.visitFee ?? 0,
        total: subtotal + (zone?.visitFee ?? 0),
        technicianId: zone ? technicianId : null,
        items: {
          create: u.codes.map((c) => ({
            testId: test(c).id,
            nameSnapshot: test(c).nameAr,
            priceSnapshot: test(c).price,
          })),
        },
        statusEvents: { create: { to: u.status, actorType: 'PATIENT' } },
      },
    });
  }

  // حجز النهارده في المعمل، ونتيجته مستنية الاعتماد
  const today = new Date(now);
  today.setUTCHours(7, 0, 0, 0);
  const pending = await prisma.booking.create({
    data: {
      code: nextBookingCode(today),
      accountId: youssef.account.id,
      profileId: youssef.self.id,
      branchId: branch.id,
      locationType: 'BRANCH',
      scheduledAt: today,
      status: 'IN_LAB',
      subtotal: test('VITD').price,
      total: test('VITD').price,
      items: {
        create: {
          testId: test('VITD').id,
          nameSnapshot: test('VITD').nameAr,
          priceSnapshot: test('VITD').price,
        },
      },
      statusEvents: { create: { to: 'IN_LAB', actorType: 'STAFF', staffId: receptionId } },
    },
  });
  await prisma.resultReport.create({
    data: {
      bookingId: pending.id,
      profileId: youssef.self.id,
      status: 'PENDING_APPROVAL',
      enteredById: chemistId,
      values: {
        create: {
          profileId: youssef.self.id,
          testId: test('VITD').id,
          valueNumeric: 36,
          unit: 'ng/mL',
          refLow: 30,
          refHigh: 100,
          flag: 'NORMAL',
          measuredAt: today,
        },
      },
    },
  });

  for (const [year, value] of sequences) {
    await prisma.codeSequence.create({ data: { scope: 'booking', year: Number(year), value } });
  }
  await prisma.codeSequence.create({ data: { scope: 'patient', year: 0, value: patientSeq } });

  // ---------------------------------------------------------------- التقييمات
  // التقييم بيظهر على الموقع بشرطين: الأدمن وافق عليه، والمريض موافق على النشر
  await prisma.consent.createMany({
    data: [ahmed, sara, mohamed, youssef].map((p) => ({
      accountId: p.account.id,
      type: 'TESTIMONIAL_PUBLISH' as const,
      granted: true,
      policyVersion: '2026-11-v1',
    })),
  });
  await prisma.testimonial.createMany({
    data: [
      {
        accountId: ahmed.account.id,
        displayName: 'أحمد م.',
        rating: 5,
        body: 'النتيجة وصلتني على الواتساب في نفس اليوم، والتعامل محترم جداً.',
        status: 'APPROVED',
        reviewedById: staff.get('ADMIN')!,
        reviewedAt: now,
      },
      {
        accountId: sara.account.id,
        displayName: 'سارة ع.',
        rating: 5,
        body: 'الفني جه البيت في الميعاد بالظبط، والسحب مكانش بيوجع خالص.',
        status: 'APPROVED',
        reviewedById: staff.get('ADMIN')!,
        reviewedAt: now,
      },
      {
        accountId: mohamed.account.id,
        displayName: 'محمد ح.',
        rating: 4,
        body: 'الرسم البياني في ملفي الصحي فرق معايا جداً في المتابعة.',
        status: 'APPROVED',
        reviewedById: staff.get('ADMIN')!,
        reviewedAt: now,
      },
      {
        accountId: youssef.account.id,
        displayName: 'يوسف س.',
        rating: 5,
        body: 'تجربة ممتازة.',
        status: 'PENDING',
      },
    ],
  });

  console.log('✔ Seed complete');
  console.log(`  Branch: ${branch.name}, zones: ${zones.length}`);
  console.log(`  Tests: ${tests.length}, packages: ${packages.length}`);
  console.log(`  Patients: ${patientSeq} (phones +201000000001 … +201000000005)`);
  console.log(`  Staff: ${staffDefs.map((s) => s.email).join(', ')}`);
  if (generated) {
    console.log(`  Staff password (generated, set SEED_STAFF_PASSWORD to choose one): ${password}`);
  }
}

main()
  .catch((err: unknown) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
