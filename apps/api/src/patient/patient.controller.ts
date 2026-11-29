import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Res,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  consentUpdateSchema,
  deletionRequestSchema,
  familyProfileInputSchema,
  profileUpdateSchema,
  testimonialInputSchema,
  type ConsentUpdate,
} from '@alraei/shared';
import type { Response } from 'express';
import type { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import type { AuthenticatedPatient } from '../auth/auth.types.js';
import { CurrentPatient, PatientAuth } from '../auth/guards.js';
import { PatientAccountsService } from '../auth/patient-accounts.service.js';
import { AppError } from '../common/app-error.js';
import { RateLimitService } from '../common/rate-limit.service.js';
import { Meta, type RequestMeta } from '../common/request-meta.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { buildTrends } from './trends.js';

type Out<T extends z.ZodType> = z.output<T>;

/** بوابة المريض: ملفات العيلة، والسجل، والرسم البياني، والموافقات، وبياناته */
@ApiTags('patient')
@Controller('patient')
@PatientAuth()
export class PatientController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accounts: PatientAccountsService,
    private readonly settings: SettingsService,
    private readonly rateLimit: RateLimitService,
    private readonly audit: AuditService,
  ) {}

  private async profileOf(accountId: string, profileId: string) {
    const profile = await this.prisma.patientProfile.findFirst({
      where: { id: profileId, accountId, isActive: true },
    });
    if (!profile) throw AppError.notFound('PROFILE_NOT_FOUND', 'الملف ده مش موجود');
    return profile;
  }

  // ------------------------------------------------------------ ملفات العيلة

  @Get('profiles')
  profiles(@CurrentPatient() p: AuthenticatedPatient) {
    return this.prisma.patientProfile.findMany({
      where: { accountId: p.accountId, isActive: true },
      orderBy: { createdAt: 'asc' },
      select: { id: true, fullName: true, relation: true, birthDate: true, sex: true },
    });
  }

  @Post('profiles')
  async addProfile(
    @Body(new ZodPipe(familyProfileInputSchema)) body: Out<typeof familyProfileInputSchema>,
    @CurrentPatient() p: AuthenticatedPatient,
  ) {
    const count = await this.prisma.patientProfile.count({
      where: { accountId: p.accountId, isActive: true },
    });
    if (count >= 15)
      throw AppError.badRequest('TOO_MANY_PROFILES', 'وصلت لأقصى عدد من أفراد العيلة');
    return this.prisma.patientProfile.create({
      data: {
        accountId: p.accountId,
        fullName: body.fullName,
        relation: body.relation,
        birthDate: body.birthDate ? new Date(body.birthDate) : null,
        sex: body.sex ?? null,
      },
    });
  }

  @Patch('profiles/:id')
  async updateProfile(
    @Param('id') id: string,
    @Body(new ZodPipe(profileUpdateSchema)) body: Out<typeof profileUpdateSchema>,
    @CurrentPatient() p: AuthenticatedPatient,
  ) {
    await this.profileOf(p.accountId, id);
    return this.prisma.patientProfile.update({
      where: { id },
      data: {
        ...(body.fullName !== undefined ? { fullName: body.fullName } : {}),
        ...(body.birthDate !== undefined
          ? { birthDate: body.birthDate ? new Date(body.birthDate) : null }
          : {}),
        ...(body.sex !== undefined ? { sex: body.sex } : {}),
      },
    });
  }

  /** بيخفي فرد العيلة من القايمة (نتايجه القديمة بتفضل محفوظة) */
  @Delete('profiles/:id')
  @HttpCode(204)
  async removeProfile(@Param('id') id: string, @CurrentPatient() p: AuthenticatedPatient) {
    const profile = await this.profileOf(p.accountId, id);
    if (profile.relation === 'SELF')
      throw AppError.badRequest('CANNOT_REMOVE_SELF', 'مينفعش تشيل ملفك الشخصي');
    await this.prisma.patientProfile.update({ where: { id }, data: { isActive: false } });
  }

  // ------------------------------------------------------------ السجل

  @Get('bookings')
  async bookings(
    @CurrentPatient() p: AuthenticatedPatient,
    @Query('profileId') profileId?: string,
  ) {
    if (profileId) await this.profileOf(p.accountId, profileId);
    const windowHours = await this.settings.get('booking.cancellationWindowHours');
    const rows = await this.prisma.booking.findMany({
      where: { accountId: p.accountId, ...(profileId ? { profileId } : {}) },
      orderBy: { scheduledAt: 'desc' },
      take: 100,
      include: {
        profile: { select: { id: true, fullName: true } },
        branch: { select: { name: true } },
        zone: { select: { name: true } },
        items: { select: { nameSnapshot: true, priceSnapshot: true } },
        reports: { where: { status: 'RELEASED' }, select: { id: true, releasedAt: true } },
      },
    });
    const now = Date.now();
    return rows.map((b) => ({
      id: b.id,
      code: b.code,
      status: b.status,
      scheduledAt: b.scheduledAt,
      locationType: b.locationType,
      branchId: b.branchId,
      zoneId: b.zoneId,
      place: b.locationType === 'HOME' ? `سحب من البيت (${b.zone?.name ?? ''})` : b.branch.name,
      address: b.address,
      profile: b.profile,
      items: b.items,
      total: b.total,
      paymentStatus: b.paymentStatus,
      result: b.reports[0] ?? null,
      canChange:
        (b.status === 'NEW' || b.status === 'CONFIRMED') &&
        b.scheduledAt.getTime() - now >= windowHours * 3_600_000,
    }));
  }

  // ------------------------------------------------------------ تابع أرقامك مع الوقت

  @Get('profiles/:id/trends')
  async trends(@Param('id') id: string, @CurrentPatient() p: AuthenticatedPatient) {
    await this.profileOf(p.accountId, id);
    const rows = await this.prisma.resultValue.findMany({
      where: { profileId: id, valueNumeric: { not: null }, report: { status: 'RELEASED' } },
      include: { test: { select: { code: true, nameAr: true } } },
    });
    return {
      series: buildTrends(rows),
      disclaimer: 'المقارنة دي للمتابعة بس ومش تشخيص. اسأل دكتورك.',
    };
  }

  // ------------------------------------------------------------ الموافقات

  @Get('consents')
  async consents(@CurrentPatient() p: AuthenticatedPatient) {
    const types = ['DATA_PROCESSING', 'MARKETING_WHATSAPP', 'TESTIMONIAL_PUBLISH'] as const;
    const entries = await Promise.all(
      types.map(async (type) => {
        const c = await this.accounts.currentConsent(p.accountId, type);
        return [
          type,
          {
            granted: c?.granted ?? false,
            at: c?.at ?? null,
            policyVersion: c?.policyVersion ?? null,
          },
        ];
      }),
    );
    return Object.fromEntries(entries);
  }

  /** الموافقة على رسايل النصايح والنشر: صريحة، ويقدر يلغيها في أي وقت */
  @Put('consents')
  async updateConsent(
    @Body(new ZodPipe(consentUpdateSchema)) body: ConsentUpdate,
    @CurrentPatient() p: AuthenticatedPatient,
    @Meta() meta: RequestMeta,
  ) {
    const c = await this.accounts.recordConsent(p.accountId, body.type, body.granted, meta);
    return { type: c.type, granted: c.granted, at: c.at };
  }

  // ------------------------------------------------------------ التقييمات

  @Post('testimonials')
  async testimonial(
    @Body(new ZodPipe(testimonialInputSchema)) body: Out<typeof testimonialInputSchema>,
    @CurrentPatient() p: AuthenticatedPatient,
    @Meta() meta: RequestMeta,
  ) {
    await this.rateLimit.consume(`testimonial:${p.accountId}`, 3, 86_400);
    await this.accounts.recordConsent(p.accountId, 'TESTIMONIAL_PUBLISH', true, meta);
    return this.prisma.testimonial.create({
      data: {
        accountId: p.accountId,
        displayName: body.displayName,
        rating: body.rating,
        body: body.body,
      },
      select: { id: true, status: true },
    });
  }

  // ------------------------------------------------------------ بياناتي (قانون 151 لسنة 2020)

  /** تحميل كل بيانات المريض في ملف JSON */
  @Get('data-export')
  async exportData(
    @CurrentPatient() p: AuthenticatedPatient,
    @Meta() meta: RequestMeta,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.rateLimit.consume(`data-export:${p.accountId}`, 5, 86_400);
    const account = await this.prisma.patientAccount.findUniqueOrThrow({
      where: { id: p.accountId },
      select: {
        patientCode: true,
        phone: true,
        referralCode: true,
        createdAt: true,
        profiles: {
          select: { fullName: true, relation: true, birthDate: true, sex: true, createdAt: true },
        },
        bookings: {
          select: {
            code: true,
            status: true,
            scheduledAt: true,
            locationType: true,
            address: true,
            total: true,
            items: { select: { nameSnapshot: true, priceSnapshot: true } },
            profile: { select: { fullName: true } },
            reports: {
              where: { status: 'RELEASED' },
              select: {
                releasedAt: true,
                values: {
                  select: {
                    valueNumeric: true,
                    valueText: true,
                    unit: true,
                    refLow: true,
                    refHigh: true,
                    flag: true,
                    measuredAt: true,
                    test: { select: { code: true, nameAr: true } },
                  },
                },
              },
            },
          },
        },
        consents: { select: { type: true, granted: true, policyVersion: true, at: true } },
        messages: { select: { channel: true, templateKey: true, status: true, createdAt: true } },
      },
    });
    await this.prisma.dataRequest.create({
      data: { accountId: p.accountId, type: 'EXPORT', status: 'COMPLETED', handledAt: new Date() },
    });
    await this.audit.record({
      actorType: 'PATIENT',
      actorId: p.accountId,
      action: 'data.export',
      entityType: 'PatientAccount',
      entityId: p.accountId,
      meta,
    });
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="alraei-data-${account.patientCode}.json"`,
    );
    res.setHeader('Cache-Control', 'no-store');
    return { exportedAt: new Date().toISOString(), account };
  }

  /** طلب حذف الحساب: الأدمن بيراجعه ويقرر (إخفاء البيانات أو حذف نهائي) */
  @Post('deletion-request')
  async requestDeletion(
    @Body(new ZodPipe(deletionRequestSchema)) body: Out<typeof deletionRequestSchema>,
    @CurrentPatient() p: AuthenticatedPatient,
    @Meta() meta: RequestMeta,
  ) {
    const pending = await this.prisma.dataRequest.findFirst({
      where: { accountId: p.accountId, type: 'DELETE', status: 'PENDING' },
    });
    if (pending) return { id: pending.id, status: pending.status };
    const request = await this.prisma.dataRequest.create({
      data: { accountId: p.accountId, type: 'DELETE', note: body.reason ?? null },
    });
    await this.audit.record({
      actorType: 'PATIENT',
      actorId: p.accountId,
      action: 'data.delete_request',
      entityType: 'DataRequest',
      entityId: request.id,
      meta,
    });
    return { id: request.id, status: request.status };
  }
}
