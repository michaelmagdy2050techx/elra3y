import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiTags } from '@nestjs/swagger';
import {
  BOOKING_STATUS_LABELS,
  maskPhone,
  resultLinkVerifySchema,
  resultValuesSchema,
  trackRequestSchema,
  trackVerifySchema,
  type ResultValuesInput,
} from '@alraei/shared';
import type { Response } from 'express';
import type { AuthenticatedPatient, AuthenticatedStaff } from '../auth/auth.types.js';
import { branchScope } from '../auth/branch-scope.js';
import { setAuthCookies } from '../auth/cookies.js';
import { CurrentPatient, CurrentStaff, PatientAuth, Roles } from '../auth/guards.js';
import { OtpService } from '../auth/otp.service.js';
import { SessionService } from '../auth/session.service.js';
import { AuditService } from '../audit/audit.service.js';
import { AppError } from '../common/app-error.js';
import { RateLimitService } from '../common/rate-limit.service.js';
import { Meta, type RequestMeta } from '../common/request-meta.js';
import { ZodPipe } from '../common/zod.pipe.js';
import type { Env } from '../config/env.js';
import { InjectEnv } from '../config/config.module.js';
import { MessagingService } from '../messaging/messaging.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ResultsService } from './results.service.js';

const MAX_PDF_BYTES = 20 * 1024 * 1024;

function pdfResponse(res: Response, data: Buffer, name: string): StreamableFile {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return new StreamableFile(data, {
    type: 'application/pdf',
    disposition: `attachment; filename="${name}.pdf"`,
    length: data.length,
  });
}

/** النتايج للكيميائي ومدير الفرع والأدمن بس. الفني والاستقبال ممنوعين. */
@ApiTags('admin: results')
@Controller('admin')
@Roles('CHEMIST', 'BRANCH_MANAGER', 'ADMIN')
export class AdminResultsController {
  constructor(
    private readonly results: ResultsService,
    private readonly prisma: PrismaService,
  ) {}

  @Get('results/pending')
  pending(@CurrentStaff() staff: AuthenticatedStaff) {
    return this.prisma.resultReport.findMany({
      where: { status: 'PENDING_APPROVAL', booking: branchScope(staff) },
      orderBy: { updatedAt: 'asc' },
      include: {
        profile: { select: { fullName: true } },
        booking: { select: { id: true, code: true, scheduledAt: true, branchId: true } },
        _count: { select: { values: true } },
      },
    });
  }

  @Get('bookings/:id/report')
  view(
    @Param('id') id: string,
    @CurrentStaff() staff: AuthenticatedStaff,
    @Meta() meta: RequestMeta,
  ) {
    return this.results.staffView(staff, id, meta);
  }

  @Put('bookings/:id/report/values')
  @Roles('CHEMIST', 'ADMIN')
  saveValues(
    @Param('id') id: string,
    @Body(new ZodPipe(resultValuesSchema)) body: ResultValuesInput,
    @CurrentStaff() staff: AuthenticatedStaff,
    @Meta() meta: RequestMeta,
  ) {
    return this.results.saveValues(staff, id, body, meta);
  }

  @Post('bookings/:id/report/pdf')
  @Roles('CHEMIST', 'ADMIN')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_PDF_BYTES, files: 1 } }))
  upload(
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentStaff() staff: AuthenticatedStaff,
    @Meta() meta: RequestMeta,
  ) {
    if (!file) throw AppError.badRequest('FILE_REQUIRED', 'اختار ملف النتيجة');
    return this.results.uploadPdf(staff, id, file.buffer, meta);
  }

  /** "اعتماد وإرسال" */
  @Post('bookings/:id/report/approve')
  @Roles('CHEMIST', 'ADMIN')
  @HttpCode(200)
  approve(
    @Param('id') id: string,
    @CurrentStaff() staff: AuthenticatedStaff,
    @Meta() meta: RequestMeta,
  ) {
    return this.results.approveAndRelease(staff, id, meta);
  }

  @Get('bookings/:id/report/pdf')
  async pdf(
    @Param('id') id: string,
    @CurrentStaff() staff: AuthenticatedStaff,
    @Meta() meta: RequestMeta,
    @Res({ passthrough: true }) res: Response,
  ) {
    const booking = await this.results.bookingForStaff(staff, id);
    const report = await this.prisma.resultReport.findFirst({ where: { bookingId: booking.id } });
    if (!report) throw AppError.notFound();
    const data = await this.results.readPdf(report, { type: 'STAFF', id: staff.staffId }, meta);
    return pdfResponse(res, data, booking.code);
  }
}

/** نتايج المريض: نتايجه هو وعيلته بس */
@ApiTags('patient')
@Controller('patient/results')
@PatientAuth()
export class PatientResultsController {
  constructor(
    private readonly results: ResultsService,
    private readonly rateLimit: RateLimitService,
  ) {}

  @Get()
  list(@CurrentPatient() patient: AuthenticatedPatient) {
    return this.results.listForPatient(patient.accountId);
  }

  @Get(':id')
  view(
    @Param('id') id: string,
    @CurrentPatient() patient: AuthenticatedPatient,
    @Meta() meta: RequestMeta,
  ) {
    return this.results.patientView(patient.accountId, id, meta);
  }

  @Get(':id/pdf')
  async pdf(
    @Param('id') id: string,
    @CurrentPatient() patient: AuthenticatedPatient,
    @Meta() meta: RequestMeta,
    @Res({ passthrough: true }) res: Response,
  ) {
    const report = await this.results.findForPatient(patient.accountId, id);
    const data = await this.results.readPdf(
      report,
      { type: 'PATIENT', id: patient.accountId },
      meta,
    );
    return pdfResponse(res, data, `result-${report.id}`);
  }

  /** "ابعتها على الواتساب": بيبعت لينك آمن جديد (مش الملف) */
  @Post(':id/send-whatsapp')
  @HttpCode(202)
  async resend(@Param('id') id: string, @CurrentPatient() patient: AuthenticatedPatient) {
    const report = await this.results.findForPatient(patient.accountId, id);
    await this.rateLimit.consume(`result-resend:${report.id}`, 3, 3600);
    await this.results.sendResultLink(report.id);
    return { sent: true };
  }
}

/** اللينك الآمن اللي بيوصل على الواتساب، و"تابع حالة تحليلك" */
@ApiTags('public')
@Controller('public')
export class PublicResultsController {
  constructor(
    private readonly results: ResultsService,
    private readonly otp: OtpService,
    private readonly messaging: MessagingService,
    private readonly sessions: SessionService,
    private readonly rateLimit: RateLimitService,
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @InjectEnv() private readonly env: Env,
  ) {}

  private async sendOtp(phone: string, code: string) {
    await this.messaging.sendNow({
      to: phone,
      templateKey: 'otp',
      variables: { code, minutes: String(Math.round(this.env.OTP_TTL_SECONDS / 60)) },
      smsFallback: true,
      redactVariables: true,
    });
  }

  /** بيبعت OTP لرقم صاحب النتيجة (مش لأي رقم يكتبه اللي فاتح اللينك) */
  @Post('results/link/:token/otp')
  @HttpCode(202)
  async linkOtp(@Param('token') token: string, @Meta() meta: RequestMeta) {
    if (meta.ip) await this.rateLimit.consume(`result-link-ip:${meta.ip}`, 20, 900);
    const { link, phone, maskedPhone } = await this.results.resolveLink(token);
    const { code } = await this.otp.issue({
      target: phone,
      purpose: 'RESULT_ACCESS',
      channel: 'WHATSAPP',
      ip: meta.ip,
      context: { reportId: link.reportId },
    });
    await this.sendOtp(phone, code);
    return { maskedPhone, expiresInSeconds: this.otp.ttlSeconds };
  }

  /** بعد الـ OTP المريض بيدخل بحسابه ويتحوّل للنتيجة */
  @Post('results/link/:token/verify')
  @HttpCode(200)
  async linkVerify(
    @Param('token') token: string,
    @Body(new ZodPipe(resultLinkVerifySchema)) body: { code: string },
    @Meta() meta: RequestMeta,
    @Res({ passthrough: true }) res: Response,
  ) {
    if (meta.ip) await this.rateLimit.consume(`result-link-verify:${meta.ip}`, 30, 900);
    const { link, phone, accountId } = await this.results.resolveLink(token);
    await this.otp.verifyLatest(phone, 'RESULT_ACCESS', body.code);
    await this.results.markLinkUsed(link.id);
    await this.audit.record({
      actorType: 'PATIENT',
      actorId: accountId,
      action: 'result.link.open',
      entityType: 'ResultReport',
      entityId: link.reportId,
      meta,
    });
    setAuthCookies(
      res,
      this.env,
      'patient',
      await this.sessions.create('patient', accountId, meta),
    );
    return { reportId: link.reportId };
  }

  /** "تابع حالة تحليلك": الرد واحد سواء الكود موجود ولا لأ */
  @Post('track/otp')
  @HttpCode(202)
  async trackOtp(
    @Body(new ZodPipe(trackRequestSchema)) body: { code: string },
    @Meta() meta: RequestMeta,
  ) {
    if (meta.ip) await this.rateLimit.consume(`track-ip:${meta.ip}`, 10, 900);
    const booking = await this.prisma.booking.findUnique({
      where: { code: body.code },
      include: { account: { select: { phone: true } } },
    });
    const phone = booking?.account.phone;
    if (phone) {
      const { code } = await this.otp.issue({
        target: phone,
        purpose: 'BOOKING_TRACK',
        channel: 'WHATSAPP',
        ip: meta.ip,
        context: { bookingId: booking.id },
      });
      await this.sendOtp(phone, code);
    }
    return { sent: true, expiresInSeconds: this.otp.ttlSeconds };
  }

  @Post('track/verify')
  @HttpCode(200)
  async trackVerify(
    @Body(new ZodPipe(trackVerifySchema)) body: { code: string; otp: string },
    @Meta() meta: RequestMeta,
  ) {
    if (meta.ip) await this.rateLimit.consume(`track-verify:${meta.ip}`, 20, 900);
    const booking = await this.prisma.booking.findUnique({
      where: { code: body.code },
      include: {
        account: { select: { phone: true } },
        branch: { select: { name: true } },
        zone: { select: { name: true } },
        items: { select: { nameSnapshot: true } },
        statusEvents: { orderBy: { at: 'asc' }, select: { to: true, at: true } },
      },
    });
    if (!booking?.account.phone) {
      throw AppError.badRequest('OTP_INVALID', 'الكود غلط أو انتهت صلاحيته. اطلب كود جديد.');
    }
    const challenge = await this.otp.verifyLatest(booking.account.phone, 'BOOKING_TRACK', body.otp);
    const ctx = challenge.context as { bookingId?: string } | null;
    if (ctx?.bookingId !== booking.id) {
      throw AppError.badRequest('OTP_INVALID', 'الكود غلط أو انتهت صلاحيته. اطلب كود جديد.');
    }
    return {
      code: booking.code,
      status: booking.status,
      statusLabel: BOOKING_STATUS_LABELS[booking.status],
      scheduledAt: booking.scheduledAt,
      place:
        booking.locationType === 'HOME'
          ? `سحب من البيت (${booking.zone?.name ?? ''})`
          : booking.branch.name,
      items: booking.items.map((i) => i.nameSnapshot),
      timeline: booking.statusEvents.map((e) => ({
        status: e.to,
        label: BOOKING_STATUS_LABELS[e.to],
        at: e.at,
      })),
      resultReady: booking.status === 'RESULT_READY' || booking.status === 'DELIVERED',
      maskedPhone: maskPhone(booking.account.phone),
    };
  }
}
