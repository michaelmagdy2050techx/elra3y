import { Injectable } from '@nestjs/common';
import {
  BOOKING_TRANSITIONS,
  toZoned,
  type BookingCreateInput,
  type BookingStatusValue,
} from '@alraei/shared';
import type { z } from 'zod';
import type { bookingCreateSchema } from '@alraei/shared';
import { AuditService } from '../audit/audit.service.js';
import { OtpService } from '../auth/otp.service.js';
import { PatientAccountsService } from '../auth/patient-accounts.service.js';
import { AppError } from '../common/app-error.js';
import { CodeSequenceService } from '../common/code-sequence.service.js';
import type { RequestMeta } from '../common/request-meta.js';
import type { ActorType, Booking, Prisma } from '../generated/prisma/client.js';
import { PaymentsService } from '../payments/payments.module.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { AvailabilityService, locationKeyOf } from './availability.service.js';
import { BookingNotificationsService } from './booking-notifications.service.js';
import { PricingService } from './pricing.service.js';

type CreateInput = z.output<typeof bookingCreateSchema>;

export interface Actor {
  type: ActorType;
  /** accountId للمريض أو staffId للموظف */
  id: string | null;
  meta: RequestMeta;
}

const ACTIVE_STATUSES: BookingStatusValue[] = ['NEW', 'CONFIRMED'];

@Injectable()
export class BookingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly availability: AvailabilityService,
    private readonly pricing: PricingService,
    private readonly accounts: PatientAccountsService,
    private readonly otp: OtpService,
    private readonly codes: CodeSequenceService,
    private readonly payments: PaymentsService,
    private readonly notifications: BookingNotificationsService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
  ) {}

  async requestOtp(phone: string, meta: RequestMeta, send: (code: string) => Promise<void>) {
    const { code } = await this.otp.issue({
      target: phone,
      purpose: 'BOOKING_VERIFY',
      channel: 'WHATSAPP',
      ip: meta.ip,
    });
    await send(code);
    return { expiresInSeconds: this.otp.ttlSeconds };
  }

  /**
   * إنشاء حجز. لو المريض مش داخل بحسابه لازم يأكد رقمه بـ OTP،
   * والحجز بيتربط بحسابه (أو بيتعمله حساب جديد).
   */
  async create(
    input: CreateInput | BookingCreateInput,
    loggedInAccountId: string | null,
    meta: RequestMeta,
  ): Promise<{ booking: Booking; accountId: string; verifiedNow: boolean }> {
    const data = input as CreateInput;
    const location = await this.availability.resolveLocation(
      data.location.type,
      data.location.type === 'BRANCH' ? data.location.branchId : data.location.zoneId,
    );
    const slotStart = new Date(data.slotStart);
    const capacity = await this.availability.assertBookable(location, slotStart);
    const quote = await this.pricing.quote({
      items: data.items,
      zoneId: location.zoneId,
      couponCode: data.couponCode,
    });
    if (data.couponCode && quote.coupon?.status !== 'APPLIED') {
      throw AppError.badRequest('COUPON_INVALID', quote.coupon?.message ?? 'كود الخصم مش صحيح');
    }

    // ---------------------------------------------------------- الحساب
    let accountId = loggedInAccountId;
    let verifiedNow = false;
    if (!accountId) {
      if (!data.otpCode) {
        throw AppError.badRequest(
          'OTP_REQUIRED',
          'محتاجين نتأكد من رقم الموبايل. اطلب كود التحقق.',
        );
      }
      await this.otp.verifyLatest(data.patient.phone, 'BOOKING_VERIFY', data.otpCode);
      accountId = (await this.accounts.findOrCreateByPhone(data.patient.phone)).account.id;
      verifiedNow = true;
    }
    await this.accounts.ensureDataProcessingConsent(accountId, meta);
    const profileId = await this.resolveProfile(accountId, data.patient);

    // ---------------------------------------------------------- الحجز
    const booking = await this.prisma.$transaction(async (tx) => {
      await this.availability.reserve(tx, location.key, slotStart, capacity);
      if (quote.couponId) {
        const used = await tx.$executeRaw`
          UPDATE "Coupon" SET "usedCount" = "usedCount" + 1
          WHERE id = ${quote.couponId} AND ("maxUses" IS NULL OR "usedCount" < "maxUses")`;
        if (used === 0) throw AppError.badRequest('COUPON_INVALID', 'كود الخصم ده خلص');
      }
      const seq = await this.codes.next('booking', toZoned(new Date()).year, tx);
      const code = `RS-${String(toZoned(new Date()).year % 100).padStart(2, '0')}-${String(seq).padStart(6, '0')}`;
      const created = await tx.booking.create({
        data: {
          code,
          accountId: accountId!,
          profileId,
          branchId: location.branchId,
          locationType: location.type,
          zoneId: location.zoneId,
          address: data.location.type === 'HOME' ? data.location.address : null,
          addressNotes: data.location.type === 'HOME' ? (data.location.addressNotes ?? null) : null,
          scheduledAt: slotStart,
          subtotal: quote.subtotal,
          visitFee: quote.visitFee,
          discount: quote.discount,
          total: quote.total,
          couponId: quote.couponId,
          paymentMethod: this.payments.method,
          notes: data.notes ?? null,
          items: {
            create: quote.lines.map((l) => ({
              testId: l.type === 'test' ? l.id : null,
              packageId: l.type === 'package' ? l.id : null,
              nameSnapshot: l.name,
              priceSnapshot: l.price,
            })),
          },
          statusEvents: { create: { to: 'NEW', actorType: 'PATIENT' } },
        },
      });
      const { initiation } = await this.payments.initiate(
        {
          bookingId: created.id,
          bookingCode: created.code,
          amount: created.total,
          customerPhone: data.patient.phone,
        },
        tx,
      );
      await this.audit.record(
        {
          actorType: 'PATIENT',
          actorId: accountId,
          action: 'booking.create',
          entityType: 'Booking',
          entityId: created.id,
          meta,
        },
        tx,
      );
      return tx.booking.update({
        where: { id: created.id },
        data: { paymentStatus: initiation.status },
      });
    });

    await this.notifications.sendConfirmation(booking.id);
    await this.notifications.scheduleReminder(booking.id);
    return { booking, accountId, verifiedNow };
  }

  private async resolveProfile(accountId: string, p: CreateInput['patient']): Promise<string> {
    if (p.profileId) {
      const profile = await this.prisma.patientProfile.findFirst({
        where: { id: p.profileId, accountId, isActive: true },
      });
      if (!profile) throw AppError.notFound('PROFILE_NOT_FOUND', 'فرد العيلة ده مش موجود');
      return profile.id;
    }
    if (p.forSelf) {
      const self = await this.prisma.patientProfile.findFirst({
        where: { accountId, relation: 'SELF', isActive: true },
      });
      if (self) return self.id;
    }
    const created = await this.prisma.patientProfile.create({
      data: {
        accountId,
        fullName: p.fullName,
        relation: p.forSelf ? 'SELF' : (p.relation ?? 'OTHER'),
        birthDate: p.birthDate ? new Date(p.birthDate) : null,
        sex: p.sex ?? null,
      },
    });
    return created.id;
  }

  /** المريض يقدر يلغي أو يغيّر الميعاد لحد عدد ساعات قبل الميعاد بيحدده الأدمن */
  private async assertPatientCanChange(booking: Booking) {
    if (!ACTIVE_STATUSES.includes(booking.status)) {
      throw AppError.badRequest('BOOKING_LOCKED', 'الحجز ده مينفعش يتعدل دلوقتي');
    }
    const hours = await this.settings.get('booking.cancellationWindowHours');
    if (booking.scheduledAt.getTime() - Date.now() < hours * 3_600_000) {
      throw AppError.badRequest(
        'CANCELLATION_WINDOW_PASSED',
        `التعديل والإلغاء متاح لحد ${hours} ساعات قبل الميعاد. كلمنا لو محتاج مساعدة.`,
      );
    }
  }

  async findForPatient(accountId: string, bookingId: string): Promise<Booking> {
    const booking = await this.prisma.booking.findFirst({ where: { id: bookingId, accountId } });
    if (!booking) throw AppError.notFound('BOOKING_NOT_FOUND', 'الحجز ده مش موجود');
    return booking;
  }

  async cancel(booking: Booking, actor: Actor, reason: string | undefined, enforceWindow: boolean) {
    if (enforceWindow) await this.assertPatientCanChange(booking);
    else this.assertTransition(booking.status, 'CANCELLED');

    const updated = await this.prisma.$transaction(async (tx) => {
      const res = await tx.booking.updateMany({
        where: { id: booking.id, status: booking.status },
        data: { status: 'CANCELLED', cancelledAt: new Date(), cancelReason: reason ?? null },
      });
      if (res.count === 0) throw AppError.badRequest('BOOKING_CHANGED', 'الحجز اتغير. حدّث الصفحة.');
      await this.availability.release(tx, locationKeyOf(booking), booking.scheduledAt);
      if (booking.couponId) {
        await tx.$executeRaw`UPDATE "Coupon" SET "usedCount" = GREATEST("usedCount" - 1, 0) WHERE id = ${booking.couponId}`;
      }
      await this.recordStatus(tx, booking, 'CANCELLED', actor, reason);
      return tx.booking.findUniqueOrThrow({ where: { id: booking.id } });
    });
    await this.notifications.cancelReminder(booking.id, booking.scheduledAt);
    return updated;
  }

  async reschedule(booking: Booking, slotStart: Date, actor: Actor, enforceWindow: boolean) {
    if (enforceWindow) await this.assertPatientCanChange(booking);
    else if (!ACTIVE_STATUSES.includes(booking.status)) {
      throw AppError.badRequest('BOOKING_LOCKED', 'الحجز ده مينفعش يتعدل دلوقتي');
    }
    const location = await this.availability.resolveLocation(
      booking.locationType,
      booking.zoneId ?? booking.branchId,
    );
    const capacity = await this.availability.assertBookable(location, slotStart);

    const updated = await this.prisma.$transaction(async (tx) => {
      await this.availability.reserve(tx, location.key, slotStart, capacity);
      await this.availability.release(tx, location.key, booking.scheduledAt);
      const res = await tx.booking.updateMany({
        where: { id: booking.id, scheduledAt: booking.scheduledAt },
        data: { scheduledAt: slotStart },
      });
      if (res.count === 0) throw AppError.badRequest('BOOKING_CHANGED', 'الحجز اتغير. حدّث الصفحة.');
      await this.audit.record(
        {
          actorType: actor.type,
          actorId: actor.id,
          action: 'booking.reschedule',
          entityType: 'Booking',
          entityId: booking.id,
          meta: actor.meta,
          metadata: { from: booking.scheduledAt.toISOString(), to: slotStart.toISOString() },
        },
        tx,
      );
      return tx.booking.findUniqueOrThrow({ where: { id: booking.id } });
    });
    await this.notifications.cancelReminder(booking.id, booking.scheduledAt);
    await this.notifications.sendConfirmation(booking.id);
    await this.notifications.scheduleReminder(booking.id);
    return updated;
  }

  assertTransition(from: BookingStatusValue, to: BookingStatusValue) {
    if (!BOOKING_TRANSITIONS[from].includes(to)) {
      throw AppError.badRequest('INVALID_TRANSITION', 'مينفعش تنقل الحجز للحالة دي');
    }
  }

  async recordStatus(
    tx: Prisma.TransactionClient,
    booking: Pick<Booking, 'id' | 'status'>,
    to: BookingStatusValue,
    actor: Actor,
    note?: string,
  ) {
    await tx.bookingStatusEvent.create({
      data: {
        bookingId: booking.id,
        from: booking.status,
        to,
        actorType: actor.type,
        staffId: actor.type === 'STAFF' ? actor.id : null,
        note: note ?? null,
      },
    });
    await this.audit.record(
      {
        actorType: actor.type,
        actorId: actor.id,
        action: `booking.status.${to.toLowerCase()}`,
        entityType: 'Booking',
        entityId: booking.id,
        meta: actor.meta,
        metadata: { from: booking.status, to },
      },
      tx,
    );
  }
}
