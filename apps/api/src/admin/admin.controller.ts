import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  addDays,
  adminBookingsQuerySchema,
  assignTechnicianSchema,
  bookingCancelSchema,
  bookingRescheduleSchema,
  bookingStatusChangeSchema,
  dashboardQuerySchema,
  dataRequestRejectSchema,
  deletionModeSchema,
  followUpRemindSchema,
  fromZoned,
  patientSearchSchema,
  paymentUpdateSchema,
  staffCreateSchema,
  staffUpdateSchema,
} from '@alraei/shared';
import { hash } from 'argon2';
import { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import type { AuthenticatedStaff } from '../auth/auth.types.js';
import { assertBranchAccess, branchScope } from '../auth/branch-scope.js';
import { CurrentStaff, Roles } from '../auth/guards.js';
import { PatientAccountsService } from '../auth/patient-accounts.service.js';
import { SessionService } from '../auth/session.service.js';
import { firstName } from '../bookings/booking-notifications.service.js';
import { BookingsService } from '../bookings/bookings.service.js';
import { AppError } from '../common/app-error.js';
import { Meta, type RequestMeta } from '../common/request-meta.js';
import { ZodPipe } from '../common/zod.pipe.js';
import type { Env } from '../config/env.js';
import { InjectEnv } from '../config/config.module.js';
import type { Prisma } from '../generated/prisma/client.js';
import { MessagingService } from '../messaging/messaging.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { DashboardService, intervalText } from './dashboard.service.js';
import { PatientDeletionService } from './patient-deletion.service.js';

type Out<T extends z.ZodType> = z.output<T>;
const actor = (staff: AuthenticatedStaff, meta: RequestMeta) => ({
  type: 'STAFF' as const,
  id: staff.staffId,
  meta,
});

// ====================================================================== الرئيسية

@ApiTags('admin: dashboard')
@Controller('admin')
export class AdminDashboardController {
  constructor(
    private readonly dashboard: DashboardService,
    private readonly prisma: PrismaService,
    private readonly accounts: PatientAccountsService,
    private readonly messaging: MessagingService,
    private readonly audit: AuditService,
    @InjectEnv() private readonly env: Env,
  ) {}

  @Get('dashboard')
  @Roles('RECEPTIONIST', 'CHEMIST', 'BRANCH_MANAGER', 'ADMIN')
  overview(
    @Query(new ZodPipe(dashboardQuerySchema)) q: Out<typeof dashboardQuerySchema>,
    @CurrentStaff() staff: AuthenticatedStaff,
  ) {
    return this.dashboard.overview(staff, q.branchId);
  }

  @Get('follow-ups')
  @Roles('RECEPTIONIST', 'BRANCH_MANAGER', 'ADMIN')
  followUps(
    @Query(new ZodPipe(dashboardQuerySchema)) q: Out<typeof dashboardQuerySchema>,
    @CurrentStaff() staff: AuthenticatedStaff,
  ) {
    return this.dashboard.followUps(staff, q.branchId);
  }

  /** "ابعت تذكير": رسالة تسويقية، فبتتبعت بس لو المريض موافق على رسايل الواتساب التسويقية */
  @Post('follow-ups/remind')
  @Roles('RECEPTIONIST', 'BRANCH_MANAGER', 'ADMIN')
  @HttpCode(202)
  async remind(
    @Body(new ZodPipe(followUpRemindSchema)) body: Out<typeof followUpRemindSchema>,
    @CurrentStaff() staff: AuthenticatedStaff,
    @Meta() meta: RequestMeta,
  ) {
    const due = (await this.dashboard.followUps(staff)).find(
      (f) => f.profileId === body.profileId && f.testId === body.testId,
    );
    if (!due)
      throw AppError.notFound('FOLLOW_UP_NOT_FOUND', 'المريض ده مش محتاج متابعة للتحليل ده دلوقتي');
    if (!due.marketingConsent) {
      throw AppError.badRequest(
        'NO_MARKETING_CONSENT',
        'المريض مش موافق على رسايل الواتساب التسويقية',
      );
    }
    if (due.lastReminderAt && Date.now() - due.lastReminderAt.getTime() < 7 * 86_400_000) {
      throw AppError.badRequest('ALREADY_REMINDED', 'اتبعتله تذكير من أقل من أسبوع');
    }
    const account = await this.prisma.patientAccount.findUniqueOrThrow({
      where: { id: due.accountId },
    });
    if (!account.phone) throw AppError.notFound();
    const log = await this.messaging.enqueue({
      to: account.phone,
      templateKey: 'follow_up',
      accountId: account.id,
      smsFallback: false,
      variables: {
        name: firstName(due.patientName),
        interval: intervalText(due.intervalDays),
        test: due.testName,
        link: `${this.env.PUBLIC_WEB_URL.replace(/\/$/, '')}/tests/${encodeURIComponent(due.testSlug)}`,
      },
    });
    await this.audit.record({
      actorType: 'STAFF',
      actorId: staff.staffId,
      action: 'followup.remind',
      entityType: 'PatientProfile',
      entityId: due.profileId,
      meta,
      metadata: { testId: due.testId },
    });
    return { messageLogId: log.id };
  }
}

// ====================================================================== الحجوزات

const bookingListInclude = {
  profile: { select: { id: true, fullName: true, sex: true, birthDate: true } },
  account: { select: { id: true, phone: true, patientCode: true } },
  branch: { select: { id: true, name: true } },
  zone: { select: { id: true, name: true } },
  technician: { select: { id: true, fullName: true } },
  items: { select: { nameSnapshot: true, priceSnapshot: true, testId: true, packageId: true } },
  reports: { select: { id: true, status: true } },
} as const satisfies Prisma.BookingInclude;

@ApiTags('admin: bookings')
@Controller('admin/bookings')
export class AdminBookingsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly bookings: BookingsService,
    private readonly audit: AuditService,
  ) {}

  private async load(staff: AuthenticatedStaff, id: string) {
    const booking = await this.prisma.booking.findUnique({ where: { id } });
    if (!booking) throw AppError.notFound();
    assertBranchAccess(staff, booking.branchId);
    return booking;
  }

  /** جدول الحجوزات (والتقويم بيستخدم نفس الـ endpoint بفترة زمنية) */
  @Get()
  @Roles('RECEPTIONIST', 'CHEMIST', 'BRANCH_MANAGER', 'ADMIN')
  async list(
    @Query(new ZodPipe(adminBookingsQuerySchema)) q: Out<typeof adminBookingsQuerySchema>,
    @CurrentStaff() staff: AuthenticatedStaff,
  ) {
    if (q.branchId) assertBranchAccess(staff, q.branchId);
    const digits = q.q?.replace(/\D/g, '') ?? '';
    const where: Prisma.BookingWhereInput = {
      ...(q.branchId ? { branchId: q.branchId } : branchScope(staff)),
      ...(q.status ? { status: q.status } : {}),
      ...(q.locationType ? { locationType: q.locationType } : {}),
      ...(q.from || q.to
        ? {
            scheduledAt: {
              ...(q.from ? { gte: fromZoned(q.from, '00:00') } : {}),
              ...(q.to ? { lt: fromZoned(addDays(q.to, 1), '00:00') } : {}),
            },
          }
        : {}),
      ...(q.q
        ? {
            OR: [
              { code: { contains: q.q.toUpperCase() } },
              { profile: { fullName: { contains: q.q, mode: 'insensitive' } } },
              { account: { patientCode: { contains: q.q.toUpperCase() } } },
              ...(digits.length >= 4
                ? [{ account: { phone: { contains: digits.replace(/^0/, '') } } }]
                : []),
            ],
          }
        : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.booking.findMany({
        where,
        include: bookingListInclude,
        orderBy: { scheduledAt: 'asc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.prisma.booking.count({ where }),
    ]);
    return { items, total, page: q.page, pageSize: q.pageSize };
  }

  @Get(':id')
  @Roles('RECEPTIONIST', 'CHEMIST', 'BRANCH_MANAGER', 'ADMIN')
  async detail(@Param('id') id: string, @CurrentStaff() staff: AuthenticatedStaff) {
    await this.load(staff, id);
    return this.prisma.booking.findUniqueOrThrow({
      where: { id },
      include: {
        ...bookingListInclude,
        coupon: { select: { code: true } },
        payments: true,
        statusEvents: {
          orderBy: { at: 'asc' },
          include: { staff: { select: { fullName: true } } },
        },
        messages: {
          orderBy: { createdAt: 'desc' },
          select: { id: true, templateKey: true, channel: true, status: true, createdAt: true },
        },
      },
    });
  }

  /** تغيير الحالة: جديد ← مؤكد ← اتسحبت العينة ← في المعمل ← (النتيجة جاهزة بالاعتماد) ← اتسلمت */
  @Post(':id/status')
  @Roles('RECEPTIONIST', 'CHEMIST', 'BRANCH_MANAGER', 'ADMIN')
  @HttpCode(200)
  async status(
    @Param('id') id: string,
    @Body(new ZodPipe(bookingStatusChangeSchema)) body: Out<typeof bookingStatusChangeSchema>,
    @CurrentStaff() staff: AuthenticatedStaff,
    @Meta() meta: RequestMeta,
  ) {
    const booking = await this.load(staff, id);
    if (staff.role === 'CHEMIST' && body.to !== 'IN_LAB') throw AppError.forbidden();
    this.bookings.assertTransition(booking.status, body.to);
    return this.prisma.$transaction(async (tx) => {
      const res = await tx.booking.updateMany({
        where: { id, status: booking.status },
        data: { status: body.to },
      });
      if (res.count === 0) throw AppError.badRequest('BOOKING_CHANGED', 'الحجز اتغير. حدّث الصفحة.');
      await this.bookings.recordStatus(tx, booking, body.to, actor(staff, meta), body.note);
      return tx.booking.findUniqueOrThrow({ where: { id }, include: bookingListInclude });
    });
  }

  @Post(':id/cancel')
  @Roles('RECEPTIONIST', 'BRANCH_MANAGER', 'ADMIN')
  @HttpCode(200)
  async cancel(
    @Param('id') id: string,
    @Body(new ZodPipe(bookingCancelSchema)) body: Out<typeof bookingCancelSchema>,
    @CurrentStaff() staff: AuthenticatedStaff,
    @Meta() meta: RequestMeta,
  ) {
    return this.bookings.cancel(await this.load(staff, id), actor(staff, meta), body.reason, false);
  }

  @Post(':id/reschedule')
  @Roles('RECEPTIONIST', 'BRANCH_MANAGER', 'ADMIN')
  @HttpCode(200)
  async reschedule(
    @Param('id') id: string,
    @Body(new ZodPipe(bookingRescheduleSchema)) body: Out<typeof bookingRescheduleSchema>,
    @CurrentStaff() staff: AuthenticatedStaff,
    @Meta() meta: RequestMeta,
  ) {
    return this.bookings.reschedule(
      await this.load(staff, id),
      new Date(body.slotStart),
      actor(staff, meta),
      false,
    );
  }

  /** تعيين فني للزيارة المنزلية (لازم يكون فني شغال وتبع نفس الفرع) */
  @Post(':id/technician')
  @Roles('RECEPTIONIST', 'BRANCH_MANAGER', 'ADMIN')
  @HttpCode(200)
  async assign(
    @Param('id') id: string,
    @Body(new ZodPipe(assignTechnicianSchema)) body: Out<typeof assignTechnicianSchema>,
    @CurrentStaff() staff: AuthenticatedStaff,
    @Meta() meta: RequestMeta,
  ) {
    const booking = await this.load(staff, id);
    if (booking.locationType !== 'HOME') {
      throw AppError.badRequest('NOT_HOME_VISIT', 'تعيين الفني للزيارات المنزلية بس');
    }
    if (body.technicianId) {
      const tech = await this.prisma.staffUser.findFirst({
        where: {
          id: body.technicianId,
          role: 'HOME_TECHNICIAN',
          isActive: true,
          branches: { some: { branchId: booking.branchId } },
        },
      });
      if (!tech) throw AppError.badRequest('INVALID_TECHNICIAN', 'الفني ده مش متاح للفرع ده');
    }
    const updated = await this.prisma.booking.update({
      where: { id },
      data: { technicianId: body.technicianId },
      include: bookingListInclude,
    });
    await this.audit.record({
      actorType: 'STAFF',
      actorId: staff.staffId,
      action: 'booking.assign_technician',
      entityType: 'Booking',
      entityId: id,
      meta,
      metadata: { technicianId: body.technicianId },
    });
    return updated;
  }

  @Post(':id/payment')
  @Roles('RECEPTIONIST', 'BRANCH_MANAGER', 'ADMIN')
  @HttpCode(200)
  async payment(
    @Param('id') id: string,
    @Body(new ZodPipe(paymentUpdateSchema)) body: Out<typeof paymentUpdateSchema>,
    @CurrentStaff() staff: AuthenticatedStaff,
    @Meta() meta: RequestMeta,
  ) {
    const booking = await this.load(staff, id);
    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.payment.updateMany({ where: { bookingId: id }, data: { status: body.status } });
      return tx.booking.update({
        where: { id },
        data: { paymentStatus: body.status },
        include: bookingListInclude,
      });
    });
    await this.audit.record({
      actorType: 'STAFF',
      actorId: staff.staffId,
      action: 'booking.payment',
      entityType: 'Booking',
      entityId: id,
      meta,
      metadata: { from: booking.paymentStatus, to: body.status },
    });
    return updated;
  }
}

// ====================================================================== الفني

const technicianStatusSchema = z.object({ to: z.literal('SAMPLE_COLLECTED') });

/** الفني بيشوف زياراته بس: الاسم والعنوان والتحاليل (من غير نتايج ولا تليفون ولا أسعار) */
@ApiTags('technician')
@Controller('technician/visits')
@Roles('HOME_TECHNICIAN')
export class TechnicianController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly bookings: BookingsService,
  ) {}

  private select = {
    id: true,
    code: true,
    status: true,
    scheduledAt: true,
    address: true,
    addressNotes: true,
    zone: { select: { name: true } },
    profile: { select: { fullName: true } },
    items: { select: { nameSnapshot: true } },
  } as const;

  @Get()
  list(@CurrentStaff() staff: AuthenticatedStaff, @Query('date') date?: string) {
    const day = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : undefined;
    return this.prisma.booking.findMany({
      where: {
        technicianId: staff.staffId,
        locationType: 'HOME',
        status: { in: ['CONFIRMED', 'SAMPLE_COLLECTED'] },
        ...(day
          ? {
              scheduledAt: {
                gte: fromZoned(day, '00:00'),
                lt: fromZoned(addDays(day, 1), '00:00'),
              },
            }
          : {}),
      },
      orderBy: { scheduledAt: 'asc' },
      select: this.select,
    });
  }

  @Post(':id/status')
  @HttpCode(200)
  async collect(
    @Param('id') id: string,
    @Body(new ZodPipe(technicianStatusSchema)) body: Out<typeof technicianStatusSchema>,
    @CurrentStaff() staff: AuthenticatedStaff,
    @Meta() meta: RequestMeta,
  ) {
    const booking = await this.prisma.booking.findFirst({
      where: { id, technicianId: staff.staffId },
    });
    if (!booking) throw AppError.notFound();
    this.bookings.assertTransition(booking.status, body.to);
    await this.prisma.$transaction(async (tx) => {
      const res = await tx.booking.updateMany({
        where: { id, status: booking.status },
        data: { status: body.to },
      });
      if (res.count === 0)
        throw AppError.badRequest('BOOKING_CHANGED', 'الزيارة اتغيرت. حدّث الصفحة.');
      await this.bookings.recordStatus(tx, booking, body.to, actor(staff, meta));
    });
    return this.prisma.booking.findUniqueOrThrow({ where: { id }, select: this.select });
  }
}

// ====================================================================== المرضى

@ApiTags('admin: patients')
@Controller('admin/patients')
export class AdminPatientsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accounts: PatientAccountsService,
    private readonly deletion: PatientDeletionService,
    private readonly audit: AuditService,
  ) {}

  /** الموظف بيشوف المرضى اللي ليهم حجوزات في فروعه بس */
  private scope(staff: AuthenticatedStaff): Prisma.PatientAccountWhereInput {
    return staff.role === 'ADMIN'
      ? {}
      : { bookings: { some: { branchId: { in: staff.branchIds } } } };
  }

  @Get()
  @Roles('RECEPTIONIST', 'CHEMIST', 'BRANCH_MANAGER', 'ADMIN')
  search(
    @Query(new ZodPipe(patientSearchSchema)) q: Out<typeof patientSearchSchema>,
    @CurrentStaff() staff: AuthenticatedStaff,
  ) {
    const digits = q.q.replace(/\D/g, '');
    return this.prisma.patientAccount.findMany({
      where: {
        anonymizedAt: null,
        ...this.scope(staff),
        OR: [
          { patientCode: { contains: q.q.toUpperCase() } },
          { profiles: { some: { fullName: { contains: q.q, mode: 'insensitive' } } } },
          ...(digits.length >= 4 ? [{ phone: { contains: digits.replace(/^0/, '') } }] : []),
        ],
      },
      take: 30,
      select: {
        id: true,
        phone: true,
        patientCode: true,
        createdAt: true,
        profiles: {
          where: { isActive: true },
          select: { id: true, fullName: true, relation: true },
        },
        _count: { select: { bookings: true } },
      },
    });
  }

  /** الملف الكامل: العيلة، وسجل الزيارات، والرسايل، والموافقات */
  @Get(':id')
  @Roles('RECEPTIONIST', 'CHEMIST', 'BRANCH_MANAGER', 'ADMIN')
  async detail(
    @Param('id') id: string,
    @CurrentStaff() staff: AuthenticatedStaff,
    @Meta() meta: RequestMeta,
  ) {
    const account = await this.prisma.patientAccount.findFirst({
      where: { id, ...this.scope(staff) },
      select: {
        id: true,
        phone: true,
        patientCode: true,
        referralCode: true,
        createdAt: true,
        lastLoginAt: true,
        anonymizedAt: true,
        profiles: {
          select: {
            id: true,
            fullName: true,
            relation: true,
            sex: true,
            birthDate: true,
            isActive: true,
          },
        },
        bookings: {
          where: branchScope(staff),
          orderBy: { scheduledAt: 'desc' },
          select: {
            id: true,
            code: true,
            status: true,
            scheduledAt: true,
            locationType: true,
            total: true,
            profile: { select: { fullName: true } },
            items: { select: { nameSnapshot: true } },
            reports: { select: { id: true, status: true, firstViewedAt: true } },
          },
        },
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 50,
          select: {
            id: true,
            channel: true,
            templateKey: true,
            status: true,
            createdAt: true,
            error: true,
          },
        },
        dataRequests: {
          orderBy: { createdAt: 'desc' },
          select: { id: true, type: true, status: true, createdAt: true },
        },
      },
    });
    if (!account) throw AppError.notFound();
    const consents = Object.fromEntries(
      await Promise.all(
        (['DATA_PROCESSING', 'MARKETING_WHATSAPP', 'TESTIMONIAL_PUBLISH'] as const).map(
          async (type) =>
            [type, (await this.accounts.currentConsent(id, type))?.granted ?? false] as const,
        ),
      ),
    );
    await this.audit.record({
      actorType: 'STAFF',
      actorId: staff.staffId,
      action: 'patient.view',
      entityType: 'PatientAccount',
      entityId: id,
      meta,
    });
    return { ...account, consents };
  }

  /** الأدمن يقدر يمسح أي مريض (إخفاء البيانات أو حذف نهائي) */
  @Post(':id/delete')
  @Roles('ADMIN')
  @HttpCode(200)
  async delete(
    @Param('id') id: string,
    @Body(new ZodPipe(deletionModeSchema)) body: Out<typeof deletionModeSchema>,
    @CurrentStaff() staff: AuthenticatedStaff,
    @Meta() meta: RequestMeta,
  ) {
    // أي طلب حذف معلّق من المريض بيتقفل قبل الحذف، لأن الحذف النهائي بيفك ربط الطلب بالحساب
    await this.prisma.dataRequest.updateMany({
      where: { accountId: id, type: 'DELETE', status: 'PENDING' },
      data: {
        status: 'COMPLETED',
        deletionMode: body.mode,
        handledById: staff.staffId,
        handledAt: new Date(),
      },
    });
    await this.deletion.delete(id, body.mode, staff.staffId, meta);
    return { ok: true, mode: body.mode };
  }
}

// ====================================================================== طلبات البيانات والتقييمات

@ApiTags('admin: compliance')
@Controller('admin')
@Roles('ADMIN')
export class AdminComplianceController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly deletion: PatientDeletionService,
    private readonly audit: AuditService,
  ) {}

  @Get('data-requests')
  dataRequests() {
    return this.prisma.dataRequest.findMany({
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      take: 200,
      include: { account: { select: { id: true, phone: true, patientCode: true } } },
    });
  }

  @Post('data-requests/:id/complete')
  @HttpCode(200)
  async complete(
    @Param('id') id: string,
    @Body(new ZodPipe(deletionModeSchema)) body: Out<typeof deletionModeSchema>,
    @CurrentStaff() staff: AuthenticatedStaff,
    @Meta() meta: RequestMeta,
  ) {
    const request = await this.prisma.dataRequest.findFirst({
      where: { id, type: 'DELETE', status: 'PENDING' },
    });
    if (!request?.accountId) throw AppError.notFound();
    await this.deletion.delete(request.accountId, body.mode, staff.staffId, meta);
    return this.prisma.dataRequest.update({
      where: { id },
      data: {
        status: 'COMPLETED',
        deletionMode: body.mode,
        handledById: staff.staffId,
        handledAt: new Date(),
        note: body.note ?? request.note,
        accountId: body.mode === 'HARD_DELETE' ? null : request.accountId,
      },
    });
  }

  @Post('data-requests/:id/reject')
  @HttpCode(200)
  async reject(
    @Param('id') id: string,
    @Body(new ZodPipe(dataRequestRejectSchema)) body: Out<typeof dataRequestRejectSchema>,
    @CurrentStaff() staff: AuthenticatedStaff,
    @Meta() meta: RequestMeta,
  ) {
    const res = await this.prisma.dataRequest.updateMany({
      where: { id, status: 'PENDING' },
      data: {
        status: 'REJECTED',
        note: body.note,
        handledById: staff.staffId,
        handledAt: new Date(),
      },
    });
    if (res.count === 0) throw AppError.notFound();
    await this.audit.record({
      actorType: 'STAFF',
      actorId: staff.staffId,
      action: 'data.request_reject',
      entityType: 'DataRequest',
      entityId: id,
      meta,
    });
    return { ok: true };
  }

  @Get('testimonials')
  testimonials(@Query('status') status?: string) {
    const s = z.enum(['PENDING', 'APPROVED', 'REJECTED']).safeParse(status);
    return this.prisma.testimonial.findMany({
      where: s.success ? { status: s.data } : {},
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  }

  @Post('testimonials/:id/review')
  @HttpCode(200)
  async review(
    @Param('id') id: string,
    @Body(new ZodPipe(z.object({ status: z.enum(['APPROVED', 'REJECTED']) })))
    body: { status: 'APPROVED' | 'REJECTED' },
    @CurrentStaff() staff: AuthenticatedStaff,
  ) {
    return this.prisma.testimonial.update({
      where: { id },
      data: { status: body.status, reviewedById: staff.staffId, reviewedAt: new Date() },
    });
  }

  @Get('audit-log')
  auditLog(@Query('entityId') entityId?: string, @Query('action') action?: string) {
    return this.prisma.auditLog.findMany({
      where: {
        ...(entityId ? { entityId } : {}),
        ...(action ? { action: { startsWith: action } } : {}),
      },
      orderBy: { at: 'desc' },
      take: 200,
    });
  }
}

// ====================================================================== الموظفين

const staffSelect = {
  id: true,
  email: true,
  fullName: true,
  phone: true,
  role: true,
  isActive: true,
  lastLoginAt: true,
  createdAt: true,
  branches: { select: { branch: { select: { id: true, name: true } } } },
} as const;

@ApiTags('admin: staff')
@Controller('admin/staff')
export class AdminStaffController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
  ) {}

  private async assertBranches(ids: string[]) {
    const unique = [...new Set(ids)];
    if ((await this.prisma.branch.count({ where: { id: { in: unique } } })) !== unique.length) {
      throw AppError.badRequest('UNKNOWN_BRANCH', 'فيه فرع مش موجود');
    }
    return unique;
  }

  /** مدير الفرع بيشوف موظفين فرعه (عشان يعين الفنيين)، والأدمن بيشوف الكل */
  @Get()
  @Roles('RECEPTIONIST', 'BRANCH_MANAGER', 'ADMIN')
  list(@CurrentStaff() staff: AuthenticatedStaff) {
    return this.prisma.staffUser.findMany({
      where:
        staff.role === 'ADMIN' ? {} : { branches: { some: { branchId: { in: staff.branchIds } } } },
      orderBy: [{ isActive: 'desc' }, { fullName: 'asc' }],
      select: staffSelect,
    });
  }

  @Post()
  @Roles('ADMIN')
  async create(
    @Body(new ZodPipe(staffCreateSchema)) body: Out<typeof staffCreateSchema>,
    @CurrentStaff() staff: AuthenticatedStaff,
    @Meta() meta: RequestMeta,
  ) {
    const branchIds = await this.assertBranches(body.branchIds);
    const created = await this.prisma.staffUser.create({
      data: {
        email: body.email,
        fullName: body.fullName,
        phone: body.phone ?? null,
        role: body.role,
        passwordHash: await hash(body.password),
        branches: { create: branchIds.map((branchId) => ({ branchId })) },
      },
      select: staffSelect,
    });
    await this.audit.record({
      actorType: 'STAFF',
      actorId: staff.staffId,
      action: 'staff.create',
      entityType: 'StaffUser',
      entityId: created.id,
      meta,
      metadata: { role: body.role },
    });
    return created;
  }

  @Patch(':id')
  @Roles('ADMIN')
  async update(
    @Param('id') id: string,
    @Body(new ZodPipe(staffUpdateSchema)) body: Out<typeof staffUpdateSchema>,
    @CurrentStaff() staff: AuthenticatedStaff,
    @Meta() meta: RequestMeta,
  ) {
    const before = await this.prisma.staffUser.findUnique({ where: { id } });
    if (!before) throw AppError.notFound();
    if (id === staff.staffId && (body.isActive === false || (body.role && body.role !== 'ADMIN'))) {
      throw AppError.badRequest('SELF_LOCKOUT', 'مينفعش توقف حسابك أو تشيل صلاحية الأدمن من نفسك');
    }
    const branchIds = body.branchIds ? await this.assertBranches(body.branchIds) : undefined;
    const updated = await this.prisma.$transaction(async (tx) => {
      if (branchIds) {
        await tx.staffBranch.deleteMany({ where: { staffId: id } });
        await tx.staffBranch.createMany({
          data: branchIds.map((branchId) => ({ staffId: id, branchId })),
        });
      }
      return tx.staffUser.update({
        where: { id },
        data: {
          ...(body.fullName !== undefined ? { fullName: body.fullName } : {}),
          ...(body.phone !== undefined ? { phone: body.phone } : {}),
          ...(body.role !== undefined ? { role: body.role } : {}),
          ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
          ...(body.password ? { passwordHash: await hash(body.password) } : {}),
        },
        select: staffSelect,
      });
    });
    // أي تغيير في الصلاحيات أو الباسورد بيقفل جلساته المفتوحة
    if (body.password || body.isActive === false || (body.role && body.role !== before.role)) {
      await this.sessions.revokeAll('staff', id);
    }
    await this.audit.record({
      actorType: 'STAFF',
      actorId: staff.staffId,
      action: 'staff.update',
      entityType: 'StaffUser',
      entityId: id,
      meta,
      metadata: {
        fields: Object.keys(body).filter((k) => k !== 'password'),
        passwordReset: !!body.password,
      },
    });
    return updated;
  }
}
