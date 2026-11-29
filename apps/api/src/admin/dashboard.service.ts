import { Injectable } from '@nestjs/common';
import { addDays, fromZoned, toZoned } from '@alraei/shared';
import type { AuthenticatedStaff } from '../auth/auth.types.js';
import { assertBranchAccess, branchScope } from '../auth/branch-scope.js';
import { PatientAccountsService } from '../auth/patient-accounts.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SettingsService } from '../settings/settings.service.js';

const DAY = 86_400_000;

export interface FollowUp {
  profileId: string;
  accountId: string;
  patientName: string;
  testId: string;
  testName: string;
  testSlug: string;
  lastAt: Date;
  dueAt: Date;
  daysOverdue: number;
  intervalDays: number;
  marketingConsent: boolean;
  lastReminderAt: Date | null;
}

/** "عدّى 3 شهور" */
export function intervalText(days: number): string {
  if (days % 30 === 0) {
    const m = days / 30;
    if (m === 1) return 'شهر';
    if (m === 2) return 'شهرين';
    if (m <= 10) return `${m} شهور`;
    return `${m} شهر`;
  }
  return `${days} يوم`;
}

@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly accounts: PatientAccountsService,
  ) {}

  /** فلتر الفرع: الفرع اللي اختاره (لو مسموحله)، وإلا كل فروعه */
  private scope(
    staff: AuthenticatedStaff,
    branchId?: string,
  ): { branchId?: { in: string[] } | string } {
    if (branchId) {
      assertBranchAccess(staff, branchId);
      return { branchId };
    }
    return branchScope(staff);
  }

  async overview(staff: AuthenticatedStaff, branchId?: string) {
    const scope = this.scope(staff, branchId);
    const today = toZoned(new Date()).date;
    const start = fromZoned(today, '00:00');
    const end = fromZoned(addDays(today, 1), '00:00');
    const unopenedDays = await this.settings.get('results.unopenedAlertDays');
    const showRevenue = staff.role === 'ADMIN' || staff.role === 'BRANCH_MANAGER';

    const todayWhere = {
      ...scope,
      scheduledAt: { gte: start, lt: end },
      status: { not: 'CANCELLED' as const },
    };
    const [todayBookings, pendingApproval, unopened] = await Promise.all([
      this.prisma.booking.findMany({
        where: todayWhere,
        orderBy: { scheduledAt: 'asc' },
        include: {
          profile: { select: { fullName: true } },
          account: { select: { phone: true, patientCode: true } },
          items: { select: { nameSnapshot: true } },
          technician: { select: { id: true, fullName: true } },
          zone: { select: { name: true } },
        },
      }),
      this.prisma.resultReport.findMany({
        where: { status: 'PENDING_APPROVAL', booking: scope },
        orderBy: { updatedAt: 'asc' },
        include: {
          profile: { select: { fullName: true } },
          booking: { select: { id: true, code: true, scheduledAt: true } },
          _count: { select: { values: true } },
        },
      }),
      this.prisma.resultReport.count({
        where: {
          status: 'RELEASED',
          firstViewedAt: null,
          releasedAt: { lt: new Date(Date.now() - unopenedDays * DAY) },
          booking: scope,
        },
      }),
    ]);

    return {
      date: today,
      stats: {
        bookings: todayBookings.length,
        homeVisits: todayBookings.filter((b) => b.locationType === 'HOME').length,
        pendingApproval: pendingApproval.length,
        unopenedResults: unopened,
        unopenedAlertDays: unopenedDays,
        revenueExpected: showRevenue ? todayBookings.reduce((s, b) => s + b.total, 0) : null,
        revenueCollected: showRevenue
          ? todayBookings.filter((b) => b.paymentStatus === 'PAID').reduce((s, b) => s + b.total, 0)
          : null,
      },
      todayBookings: todayBookings.map((b) => ({
        id: b.id,
        code: b.code,
        scheduledAt: b.scheduledAt,
        status: b.status,
        locationType: b.locationType,
        zone: b.zone?.name ?? null,
        patientName: b.profile.fullName,
        phone: b.account.phone,
        patientCode: b.account.patientCode,
        items: b.items.map((i) => i.nameSnapshot),
        technician: b.technician,
        total: b.total,
        paymentStatus: b.paymentStatus,
      })),
      pendingResults: pendingApproval.map((r) => ({
        reportId: r.id,
        bookingId: r.booking.id,
        bookingCode: r.booking.code,
        patientName: r.profile.fullName,
        scheduledAt: r.booking.scheduledAt,
        valueCount: r._count.values,
        hasPdf: !!r.pdfFileId,
      })),
      topTests: await this.topTests(scope),
      followUps: (await this.followUps(staff, branchId)).slice(0, 20),
    };
  }

  /** أكتر التحاليل طلباً في آخر 30 يوم (بما فيها اللي جوه الباقات) */
  async topTests(scope: object, days = 30) {
    const items = await this.prisma.bookingItem.findMany({
      where: {
        booking: {
          ...scope,
          status: { not: 'CANCELLED' },
          createdAt: { gte: new Date(Date.now() - days * DAY) },
        },
      },
      select: {
        test: { select: { id: true, nameAr: true } },
        package: {
          select: { items: { select: { test: { select: { id: true, nameAr: true } } } } },
        },
      },
    });
    const counts = new Map<string, { testId: string; name: string; count: number }>();
    for (const i of items) {
      for (const t of i.test ? [i.test] : (i.package?.items.map((x) => x.test) ?? [])) {
        const c = counts.get(t.id) ?? { testId: t.id, name: t.nameAr, count: 0 };
        c.count++;
        counts.set(t.id, c);
      }
    }
    return [...counts.values()].sort((a, b) => b.count - a.count).slice(0, 10);
  }

  /**
   * "محتاجين متابعة": آخر نتيجة لتحليل دوري (زي السكر التراكمي كل 3 شهور) عدّى عليها
   * فترة إعادة التحليل، ومفيش حجز جاي فيه نفس التحليل.
   */
  async followUps(staff: AuthenticatedStaff, branchId?: string): Promise<FollowUp[]> {
    const scope = this.scope(staff, branchId);
    const ids =
      typeof scope.branchId === 'string'
        ? [scope.branchId]
        : (scope.branchId as { in: string[] } | undefined)?.in;
    const branchFilter = ids
      ? Prisma.sql`AND b."branchId" IN (${Prisma.join(ids.length ? ids : [''])})`
      : Prisma.empty;

    const latest = await this.prisma.$queryRaw<
      {
        profileId: string;
        accountId: string;
        fullName: string;
        testId: string;
        nameAr: string;
        slug: string;
        retestIntervalDays: number;
        measuredAt: Date;
      }[]
    >`
      SELECT DISTINCT ON (rv."profileId", rv."testId")
        rv."profileId", p."accountId", p."fullName", rv."testId", t."nameAr", t.slug,
        t."retestIntervalDays", rv."measuredAt"
      FROM "ResultValue" rv
      JOIN "ResultReport" rr ON rr.id = rv."reportId" AND rr.status = 'RELEASED'
      JOIN "Booking" b ON b.id = rr."bookingId"
      JOIN "LabTest" t ON t.id = rv."testId" AND t."retestIntervalDays" IS NOT NULL AND t."isActive"
      JOIN "PatientProfile" p ON p.id = rv."profileId" AND p."isActive"
      JOIN "PatientAccount" a ON a.id = p."accountId" AND a."anonymizedAt" IS NULL
      WHERE TRUE ${branchFilter}
      ORDER BY rv."profileId", rv."testId", rv."measuredAt" DESC`;

    const now = Date.now();
    const due = latest.filter((r) => r.measuredAt.getTime() + r.retestIntervalDays * DAY <= now);
    if (due.length === 0) return [];

    const profileIds = [...new Set(due.map((d) => d.profileId))];
    const accountIds = [...new Set(due.map((d) => d.accountId))];
    const [upcoming, reminders, consents] = await Promise.all([
      this.prisma.booking.findMany({
        where: {
          profileId: { in: profileIds },
          status: { in: ['NEW', 'CONFIRMED'] },
          scheduledAt: { gt: new Date() },
        },
        select: {
          profileId: true,
          items: {
            select: { testId: true, package: { select: { items: { select: { testId: true } } } } },
          },
        },
      }),
      this.prisma.messageLog.findMany({
        where: { templateKey: 'follow_up', accountId: { in: accountIds } },
        orderBy: { createdAt: 'desc' },
        select: { accountId: true, variables: true, createdAt: true },
      }),
      Promise.all(
        accountIds.map(
          async (id) =>
            [
              id,
              (await this.accounts.currentConsent(id, 'MARKETING_WHATSAPP'))?.granted ?? false,
            ] as const,
        ),
      ),
    ]);
    const booked = new Set(
      upcoming.flatMap((b) =>
        b.items
          .flatMap((i) => [i.testId, ...(i.package?.items.map((x) => x.testId) ?? [])])
          .map((t) => `${b.profileId}|${t}`),
      ),
    );
    const consentOf = new Map(consents);

    return due
      .filter((d) => !booked.has(`${d.profileId}|${d.testId}`))
      .map((d) => {
        const dueAt = new Date(d.measuredAt.getTime() + d.retestIntervalDays * DAY);
        // كل متغيرات الرسالة بتتبعت لـ Meta، فبنربط التذكير بالمريض والتحليل من الاسم مش من id
        const last = reminders.find(
          (m) =>
            m.accountId === d.accountId &&
            (m.variables as { variables?: { test?: string; name?: string } } | null)?.variables
              ?.test === d.nameAr &&
            (m.variables as { variables?: { name?: string } }).variables?.name ===
              d.fullName.split(/\s+/)[0],
        );
        return {
          profileId: d.profileId,
          accountId: d.accountId,
          patientName: d.fullName,
          testId: d.testId,
          testName: d.nameAr,
          testSlug: d.slug,
          lastAt: d.measuredAt,
          dueAt,
          daysOverdue: Math.floor((now - dueAt.getTime()) / DAY),
          intervalDays: d.retestIntervalDays,
          marketingConsent: consentOf.get(d.accountId) ?? false,
          lastReminderAt: last?.createdAt ?? null,
        };
      })
      .sort((a, b) => b.daysOverdue - a.daysOverdue);
  }
}
