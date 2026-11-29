import { createHash, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import {
  ageInDays,
  computeNumericFlag,
  maskPhone,
  pickReferenceRange,
  type ResultValuesInput,
} from '@alraei/shared';
import { AuditService } from '../audit/audit.service.js';
import type { AuthenticatedStaff } from '../auth/auth.types.js';
import { assertBranchAccess } from '../auth/branch-scope.js';
import { AppError } from '../common/app-error.js';
import type { RequestMeta } from '../common/request-meta.js';
import type { Env } from '../config/env.js';
import { InjectEnv } from '../config/config.module.js';
import type {
  ActorType,
  Booking,
  BookingStatus,
  Prisma,
  ResultReport,
} from '../generated/prisma/client.js';
import { MessagingService } from '../messaging/messaging.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { EncryptedFileService } from '../storage/encrypted-file.service.js';
import { BookingsService } from '../bookings/bookings.service.js';
import { firstName } from '../bookings/booking-notifications.service.js';

const EDITABLE_BOOKING: BookingStatus[] = ['SAMPLE_COLLECTED', 'IN_LAB'];

export const reportInclude = {
  values: {
    include: { test: { select: { id: true, code: true, nameAr: true, nameEn: true } } },
    orderBy: { test: { nameAr: 'asc' } },
  },
  pdfFile: { select: { id: true, size: true, mime: true } },
  profile: { select: { id: true, fullName: true, relation: true } },
  booking: { select: { id: true, code: true, scheduledAt: true, status: true } },
} as const satisfies Prisma.ResultReportInclude;

/**
 * النتايج: الكيميائي بيدخل القيم أو بيرفع PDF، وبعدين بيعتمد.
 * بعد الاعتماد المريض بيوصله لينك آمن على الواتساب (من غير الملف نفسه).
 */
@Injectable()
export class ResultsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly files: EncryptedFileService,
    private readonly messaging: MessagingService,
    private readonly settings: SettingsService,
    private readonly bookings: BookingsService,
    private readonly audit: AuditService,
    @InjectEnv() private readonly env: Env,
  ) {}

  // ------------------------------------------------------------ للموظفين

  async bookingForStaff(staff: AuthenticatedStaff, bookingId: string) {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        profile: true,
        items: {
          include: {
            test: { include: { referenceRanges: true } },
            package: {
              include: { items: { include: { test: { include: { referenceRanges: true } } } } },
            },
          },
        },
      },
    });
    if (!booking) throw AppError.notFound();
    assertBranchAccess(staff, booking.branchId);
    return booking;
  }

  /** التحاليل المطلوبة في الحجز (بما فيها اللي جوه الباقات) */
  private bookedTests(booking: Awaited<ReturnType<ResultsService['bookingForStaff']>>) {
    const tests = booking.items.flatMap((i) =>
      i.test ? [i.test] : (i.package?.items.map((x) => x.test) ?? []),
    );
    return new Map(tests.map((t) => [t.id, t]));
  }

  async reportForBooking(bookingId: string) {
    return this.prisma.resultReport.findFirst({ where: { bookingId }, include: reportInclude });
  }

  async staffView(staff: AuthenticatedStaff, bookingId: string, meta: RequestMeta) {
    const booking = await this.bookingForStaff(staff, bookingId);
    const report = await this.reportForBooking(booking.id);
    if (report) {
      await this.audit.record({
        actorType: 'STAFF',
        actorId: staff.staffId,
        action: 'result.view',
        entityType: 'ResultReport',
        entityId: report.id,
        meta,
      });
    }
    const tests = [...this.bookedTests(booking).values()].map((t) => ({
      id: t.id,
      code: t.code,
      nameAr: t.nameAr,
      resultType: t.resultType,
      defaultUnit: t.defaultUnit,
    }));
    return {
      booking: { id: booking.id, code: booking.code, status: booking.status },
      tests,
      report,
    };
  }

  /** حفظ القيم: المعدل الطبيعي والعلامة (عالي/طبيعي/واطي) بيتحسبوا حسب نوع المريض وسنه */
  async saveValues(
    staff: AuthenticatedStaff,
    bookingId: string,
    input: ResultValuesInput,
    meta: RequestMeta,
  ) {
    const booking = await this.bookingForStaff(staff, bookingId);
    this.assertEditable(booking);
    const tests = this.bookedTests(booking);
    const measuredAt = booking.scheduledAt;
    const facts = {
      sex: booking.profile.sex,
      ageDays: ageInDays(booking.profile.birthDate, measuredAt),
    };

    const rows = input.values.map((v) => {
      const test = tests.get(v.testId);
      if (!test)
        throw AppError.badRequest('TEST_NOT_IN_BOOKING', 'فيه تحليل مش من تحاليل الحجز ده');
      const unit = v.unit ?? test.defaultUnit ?? null;
      const range = unit ? pickReferenceRange(test.referenceRanges, unit, facts) : null;
      const numeric = v.valueNumeric ?? null;
      return {
        testId: test.id,
        profileId: booking.profileId,
        valueNumeric: numeric,
        valueText: v.valueText ?? null,
        unit,
        refLow: range?.low ?? null,
        refHigh: range?.high ?? null,
        refText: range?.text ?? null,
        flag:
          numeric !== null
            ? computeNumericFlag(numeric, range?.low ?? null, range?.high ?? null)
            : null,
        measuredAt,
      };
    });

    const report = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.resultReport.findFirst({ where: { bookingId } });
      const report =
        existing ??
        (await tx.resultReport.create({
          data: { bookingId, profileId: booking.profileId, enteredById: staff.staffId },
        }));
      for (const row of rows) {
        await tx.resultValue.upsert({
          where: { reportId_testId: { reportId: report.id, testId: row.testId } },
          create: { ...row, reportId: report.id },
          update: row,
        });
      }
      await tx.resultReport.update({
        where: { id: report.id },
        data: { status: 'PENDING_APPROVAL', enteredById: staff.staffId },
      });
      await this.moveToLab(tx, booking, staff, meta);
      await this.audit.record(
        {
          actorType: 'STAFF',
          actorId: staff.staffId,
          action: 'result.update',
          entityType: 'ResultReport',
          entityId: report.id,
          meta,
          metadata: { tests: rows.map((r) => r.testId) },
        },
        tx,
      );
      return report;
    });
    return this.prisma.resultReport.findUniqueOrThrow({
      where: { id: report.id },
      include: reportInclude,
    });
  }

  async uploadPdf(staff: AuthenticatedStaff, bookingId: string, file: Buffer, meta: RequestMeta) {
    const booking = await this.bookingForStaff(staff, bookingId);
    this.assertEditable(booking);
    if (file.subarray(0, 5).toString('latin1') !== '%PDF-') {
      throw AppError.badRequest('INVALID_PDF', 'الملف لازم يكون PDF');
    }
    const stored = await this.files.store({
      data: file,
      mime: 'application/pdf',
      prefix: 'results',
    });
    const report = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.resultReport.findFirst({ where: { bookingId } });
      const oldFileId = existing?.pdfFileId ?? null;
      const report = existing
        ? await tx.resultReport.update({
            where: { id: existing.id },
            data: { pdfFileId: stored.id, status: 'PENDING_APPROVAL', enteredById: staff.staffId },
          })
        : await tx.resultReport.create({
            data: {
              bookingId,
              profileId: booking.profileId,
              pdfFileId: stored.id,
              status: 'PENDING_APPROVAL',
              enteredById: staff.staffId,
            },
          });
      await this.moveToLab(tx, booking, staff, meta);
      await this.audit.record(
        {
          actorType: 'STAFF',
          actorId: staff.staffId,
          action: 'result.upload',
          entityType: 'ResultReport',
          entityId: report.id,
          meta,
          metadata: { size: file.length, replaced: oldFileId },
        },
        tx,
      );
      return { report, oldFileId };
    });
    if (report.oldFileId) await this.files.remove(report.oldFileId).catch(() => undefined);
    return this.prisma.resultReport.findUniqueOrThrow({
      where: { id: report.report.id },
      include: reportInclude,
    });
  }

  /** "اعتماد وإرسال": النتيجة تبقى جاهزة، والمريض يوصله لينك آمن على الواتساب */
  async approveAndRelease(staff: AuthenticatedStaff, bookingId: string, meta: RequestMeta) {
    const booking = await this.bookingForStaff(staff, bookingId);
    this.assertEditable(booking);
    const report = await this.prisma.resultReport.findFirst({
      where: { bookingId },
      include: { _count: { select: { values: true } } },
    });
    if (!report || (report._count.values === 0 && !report.pdfFileId)) {
      throw AppError.badRequest('REPORT_EMPTY', 'دخّل القيم أو ارفع ملف النتيجة الأول');
    }

    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      const res = await tx.resultReport.updateMany({
        where: { id: report.id, status: { not: 'RELEASED' } },
        data: { status: 'RELEASED', approvedById: staff.staffId, approvedAt: now, releasedAt: now },
      });
      if (res.count === 0)
        throw AppError.badRequest('ALREADY_RELEASED', 'النتيجة دي اتعتمدت قبل كده');
      const actor = { type: 'STAFF' as ActorType, id: staff.staffId, meta };
      let status = booking.status;
      if (status === 'SAMPLE_COLLECTED') {
        await this.bookings.recordStatus(tx, { id: booking.id, status }, 'IN_LAB', actor);
        status = 'IN_LAB';
      }
      await tx.booking.update({ where: { id: booking.id }, data: { status: 'RESULT_READY' } });
      await this.bookings.recordStatus(tx, { id: booking.id, status }, 'RESULT_READY', actor);
      await this.audit.record(
        {
          actorType: 'STAFF',
          actorId: staff.staffId,
          action: 'result.approve',
          entityType: 'ResultReport',
          entityId: report.id,
          meta,
        },
        tx,
      );
    });
    await this.sendResultLink(report.id);
    return this.prisma.resultReport.findUniqueOrThrow({
      where: { id: report.id },
      include: reportInclude,
    });
  }

  private assertEditable(booking: Pick<Booking, 'status'>) {
    if (!EDITABLE_BOOKING.includes(booking.status)) {
      throw AppError.badRequest(
        'BOOKING_NOT_IN_LAB',
        booking.status === 'RESULT_READY' || booking.status === 'DELIVERED'
          ? 'النتيجة اتعتمدت واتبعتت، ومينفعش تتعدل'
          : 'لازم العينة تتسحب الأول',
      );
    }
  }

  private async moveToLab(
    tx: Prisma.TransactionClient,
    booking: Pick<Booking, 'id' | 'status'>,
    staff: AuthenticatedStaff,
    meta: RequestMeta,
  ) {
    if (booking.status !== 'SAMPLE_COLLECTED') return;
    const res = await tx.booking.updateMany({
      where: { id: booking.id, status: 'SAMPLE_COLLECTED' },
      data: { status: 'IN_LAB' },
    });
    if (res.count) {
      await this.bookings.recordStatus(tx, booking, 'IN_LAB', {
        type: 'STAFF',
        id: staff.staffId,
        meta,
      });
    }
  }

  // ------------------------------------------------------------ اللينك الآمن

  /** لينك صالح لمدة محددة (من الإعدادات)، وبنخزن الـ hash بتاعه بس */
  async createAccessLink(reportId: string): Promise<string> {
    const token = randomBytes(32).toString('base64url');
    const days = await this.settings.get('results.linkValidityDays');
    await this.prisma.resultAccessLink.create({
      data: {
        reportId,
        tokenHash: hashToken(token),
        expiresAt: new Date(Date.now() + days * 86_400_000),
      },
    });
    return `${this.env.PUBLIC_WEB_URL.replace(/\/$/, '')}/r/${token}`;
  }

  async sendResultLink(reportId: string) {
    const report = await this.prisma.resultReport.findUniqueOrThrow({
      where: { id: reportId },
      include: { profile: true, booking: { include: { account: true } } },
    });
    const phone = report.booking.account.phone;
    if (!phone) return null;
    const link = await this.createAccessLink(report.id);
    return this.messaging.enqueue({
      to: phone,
      templateKey: 'result_ready',
      accountId: report.booking.accountId,
      bookingId: report.bookingId,
      variables: { name: firstName(report.profile.fullName), link },
    });
  }

  async resolveLink(token: string) {
    const link = await this.prisma.resultAccessLink.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { report: { include: { booking: { include: { account: true } } } } },
    });
    if (
      !link ||
      link.revokedAt ||
      link.expiresAt <= new Date() ||
      link.report.status !== 'RELEASED'
    ) {
      throw AppError.notFound(
        'LINK_INVALID',
        'اللينك ده انتهت صلاحيته. ادخل على ملفك الصحي أو اطلب لينك جديد.',
      );
    }
    const phone = link.report.booking.account.phone;
    if (!phone) throw AppError.notFound('LINK_INVALID', 'اللينك ده مبقاش صالح');
    return { link, phone, accountId: link.report.booking.accountId, maskedPhone: maskPhone(phone) };
  }

  async markLinkUsed(linkId: string) {
    await this.prisma.resultAccessLink.update({
      where: { id: linkId },
      data: { lastUsedAt: new Date() },
    });
  }

  // ------------------------------------------------------------ للمريض

  async listForPatient(accountId: string) {
    return this.prisma.resultReport.findMany({
      where: { status: 'RELEASED', booking: { accountId } },
      orderBy: { releasedAt: 'desc' },
      include: {
        profile: { select: { id: true, fullName: true, relation: true } },
        booking: { select: { id: true, code: true, scheduledAt: true } },
        pdfFile: { select: { id: true } },
        _count: { select: { values: true } },
      },
    });
  }

  /** نتيجة لمريض: لازم تكون معتمدة ومن حجوزات حسابه، وإلا "مش موجودة" */
  async findForPatient(accountId: string, reportId: string): Promise<ResultReport> {
    const report = await this.prisma.resultReport.findFirst({
      where: { id: reportId, status: 'RELEASED', booking: { accountId } },
    });
    if (!report) throw AppError.notFound('RESULT_NOT_FOUND', 'النتيجة دي مش موجودة');
    return report;
  }

  async patientView(accountId: string, reportId: string, meta: RequestMeta) {
    const report = await this.findForPatient(accountId, reportId);
    await this.prisma.$transaction(async (tx) => {
      if (!report.firstViewedAt) {
        await tx.resultReport.update({
          where: { id: report.id },
          data: { firstViewedAt: new Date() },
        });
        const booking = await tx.booking.findUniqueOrThrow({ where: { id: report.bookingId } });
        if (booking.status === 'RESULT_READY') {
          await tx.booking.update({ where: { id: booking.id }, data: { status: 'DELIVERED' } });
          await this.bookings.recordStatus(tx, booking, 'DELIVERED', {
            type: 'PATIENT',
            id: accountId,
            meta,
          });
        }
      }
      await this.audit.record(
        {
          actorType: 'PATIENT',
          actorId: accountId,
          action: 'result.view',
          entityType: 'ResultReport',
          entityId: report.id,
          meta,
        },
        tx,
      );
    });
    return this.prisma.resultReport.findUniqueOrThrow({
      where: { id: report.id },
      include: reportInclude,
    });
  }

  async readPdf(report: ResultReport, actor: { type: ActorType; id: string }, meta: RequestMeta) {
    if (!report.pdfFileId) throw AppError.notFound('PDF_NOT_FOUND', 'مفيش ملف PDF للنتيجة دي');
    const { data } = await this.files.read(report.pdfFileId);
    await this.audit.record({
      actorType: actor.type,
      actorId: actor.id,
      action: 'result.download',
      entityType: 'ResultReport',
      entityId: report.id,
      meta,
    });
    return data;
  }
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
