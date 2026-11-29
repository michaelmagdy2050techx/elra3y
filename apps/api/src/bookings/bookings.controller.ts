import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  availabilityQuerySchema,
  bookingCancelSchema,
  bookingCreateSchema,
  bookingOtpRequestSchema,
  bookingQuoteSchema,
  bookingRescheduleSchema,
} from '@alraei/shared';
import type { Response } from 'express';
import type { z } from 'zod';
import type { AuthenticatedPatient } from '../auth/auth.types.js';
import { setAuthCookies } from '../auth/cookies.js';
import {
  CurrentPatient,
  OptionalPatient,
  OptionalPatientAuthGuard,
  PatientAuth,
} from '../auth/guards.js';
import { SessionService } from '../auth/session.service.js';
import { Meta, type RequestMeta } from '../common/request-meta.js';
import { RateLimitService } from '../common/rate-limit.service.js';
import { ZodPipe } from '../common/zod.pipe.js';
import type { Env } from '../config/env.js';
import { InjectEnv } from '../config/config.module.js';
import { MessagingService } from '../messaging/messaging.service.js';
import { AvailabilityService } from './availability.service.js';
import { BookingsService } from './bookings.service.js';
import { PricingService } from './pricing.service.js';

type Out<T extends z.ZodType> = z.output<T>;

const summary = (b: {
  id: string;
  code: string;
  status: string;
  scheduledAt: Date;
  total: number;
}) => ({
  id: b.id,
  code: b.code,
  status: b.status,
  scheduledAt: b.scheduledAt,
  total: b.total,
});

@ApiTags('booking')
@Controller('public/booking')
export class PublicBookingController {
  constructor(
    private readonly availability: AvailabilityService,
    private readonly pricing: PricingService,
    private readonly bookings: BookingsService,
    private readonly messaging: MessagingService,
    private readonly sessions: SessionService,
    private readonly rateLimit: RateLimitService,
    @InjectEnv() private readonly env: Env,
  ) {}

  /** المواعيد المتاحة لعدد أيام (المليانة مبتظهرش) */
  @Get('availability')
  availabilityDays(
    @Query(new ZodPipe(availabilityQuerySchema)) q: Out<typeof availabilityQuerySchema>,
  ) {
    return this.availability.days(q.locationType, q.locationId, q.from, q.days);
  }

  /** الملخص: الإجمالي ورسوم الزيارة وكود الخصم والتحضير */
  @Post('quote')
  @HttpCode(200)
  async quote(
    @Body(new ZodPipe(bookingQuoteSchema)) body: Out<typeof bookingQuoteSchema>,
    @Meta() meta: RequestMeta,
  ) {
    if (meta.ip && body.couponCode) await this.rateLimit.consume(`coupon:${meta.ip}`, 30, 600);
    const { couponId: _couponId, ...quote } = await this.pricing.quote({
      items: body.items,
      zoneId: body.location?.type === 'HOME' ? body.location.zoneId : null,
      couponCode: body.couponCode,
    });
    return quote;
  }

  @Post('otp')
  @HttpCode(202)
  requestOtp(
    @Body(new ZodPipe(bookingOtpRequestSchema)) body: { phone: string },
    @Meta() meta: RequestMeta,
  ) {
    return this.bookings.requestOtp(body.phone, meta, async (code) => {
      await this.messaging.sendNow({
        to: body.phone,
        templateKey: 'otp',
        variables: { code, minutes: String(Math.round(this.env.OTP_TTL_SECONDS / 60)) },
        smsFallback: true,
        redactVariables: true,
      });
    });
  }

  /** إنشاء الحجز. لو المريض أكد رقمه بالـ OTP بيدخل بحسابه أوتوماتيك. */
  @Post()
  @UseGuards(OptionalPatientAuthGuard)
  async create(
    @Body(new ZodPipe(bookingCreateSchema)) body: Out<typeof bookingCreateSchema>,
    @OptionalPatient() patient: AuthenticatedPatient | undefined,
    @Meta() meta: RequestMeta,
    @Res({ passthrough: true }) res: Response,
  ) {
    if (meta.ip) await this.rateLimit.consume(`booking:${meta.ip}`, 10, 3600);
    const { booking, accountId, verifiedNow } = await this.bookings.create(
      body,
      patient?.accountId ?? null,
      meta,
    );
    if (verifiedNow) {
      setAuthCookies(
        res,
        this.env,
        'patient',
        await this.sessions.create('patient', accountId, meta),
      );
    }
    return summary(booking);
  }
}

@ApiTags('patient')
@Controller('patient/bookings')
@PatientAuth()
export class PatientBookingsController {
  constructor(private readonly bookings: BookingsService) {}

  @Post(':id/cancel')
  @HttpCode(200)
  async cancel(
    @Param('id') id: string,
    @Body(new ZodPipe(bookingCancelSchema)) body: Out<typeof bookingCancelSchema>,
    @CurrentPatient() patient: AuthenticatedPatient,
    @Meta() meta: RequestMeta,
  ) {
    const booking = await this.bookings.findForPatient(patient.accountId, id);
    const updated = await this.bookings.cancel(
      booking,
      { type: 'PATIENT', id: patient.accountId, meta },
      body.reason,
      true,
    );
    return summary(updated);
  }

  @Post(':id/reschedule')
  @HttpCode(200)
  async reschedule(
    @Param('id') id: string,
    @Body(new ZodPipe(bookingRescheduleSchema)) body: Out<typeof bookingRescheduleSchema>,
    @CurrentPatient() patient: AuthenticatedPatient,
    @Meta() meta: RequestMeta,
  ) {
    const booking = await this.bookings.findForPatient(patient.accountId, id);
    const updated = await this.bookings.reschedule(
      booking,
      new Date(body.slotStart),
      { type: 'PATIENT', id: patient.accountId, meta },
      true,
    );
    return summary(updated);
  }
}
