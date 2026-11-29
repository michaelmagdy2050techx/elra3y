import { Injectable, Logger } from '@nestjs/common';
import { formatArabicDateTime, formatEgp } from '@alraei/shared';
import { MessagingService } from '../messaging/messaging.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SettingsService } from '../settings/settings.service.js';

const MAX_PARAM_LENGTH = 900; // حد Meta لمتغير الـ template حوالي 1024 حرف

/** رسايل الحجز: التأكيد فوراً، والتذكير قبل الميعاد بتعليمات التحضير */
@Injectable()
export class BookingNotificationsService {
  private readonly logger = new Logger('BookingNotifications');

  constructor(
    private readonly prisma: PrismaService,
    private readonly messaging: MessagingService,
    private readonly settings: SettingsService,
  ) {}

  private load(bookingId: string) {
    return this.prisma.booking.findUniqueOrThrow({
      where: { id: bookingId },
      include: {
        account: { select: { id: true, phone: true } },
        profile: { select: { fullName: true } },
        branch: { select: { name: true } },
        zone: { select: { name: true } },
        items: {
          include: {
            test: { select: { fastingHours: true, preparation: true } },
            package: {
              select: {
                items: { select: { test: { select: { fastingHours: true, preparation: true } } } },
              },
            },
          },
        },
      },
    });
  }

  static reminderJobId(bookingId: string, scheduledAt: Date): string {
    return `reminder:${bookingId}:${scheduledAt.getTime()}`;
  }

  async sendConfirmation(bookingId: string): Promise<void> {
    const b = await this.load(bookingId);
    if (!b.account.phone) return;
    await this.messaging.enqueue({
      to: b.account.phone,
      templateKey: 'booking_confirmation',
      accountId: b.account.id,
      bookingId: b.id,
      variables: {
        name: firstName(b.profile.fullName),
        code: b.code,
        date: formatArabicDateTime(b.scheduledAt),
        place: b.locationType === 'HOME' ? `سحب من البيت (${b.zone?.name ?? ''})` : b.branch.name,
        total: formatEgp(b.total),
      },
    });
  }

  /** بيجدول التذكير قبل الميعاد. لو الميعاد قريب أوي، التأكيد كفاية. */
  async scheduleReminder(bookingId: string): Promise<void> {
    const b = await this.load(bookingId);
    if (!b.account.phone) return;
    const hoursBefore = await this.settings.get('booking.reminderHoursBefore');
    const sendAt = new Date(b.scheduledAt.getTime() - hoursBefore * 3_600_000);
    if (sendAt.getTime() < Date.now() + 10 * 60_000) return;

    const tests = b.items.flatMap((i) =>
      i.test ? [i.test] : (i.package?.items.map((x) => x.test) ?? []),
    );
    await this.messaging.enqueue(
      {
        to: b.account.phone,
        templateKey: 'booking_reminder',
        accountId: b.account.id,
        bookingId: b.id,
        variables: {
          name: firstName(b.profile.fullName),
          date: formatArabicDateTime(b.scheduledAt),
          preparation: preparationText(tests),
        },
      },
      { sendAt, jobId: BookingNotificationsService.reminderJobId(b.id, b.scheduledAt) },
    );
  }

  async cancelReminder(bookingId: string, scheduledAt: Date): Promise<void> {
    await this.messaging.cancelScheduled(
      BookingNotificationsService.reminderJobId(bookingId, scheduledAt),
    );
  }
}

export function firstName(fullName: string): string {
  return fullName.trim().split(/\s+/)[0] ?? fullName;
}

/** نص التحضير لكل التحاليل: الصيام الأطول، وبعده التعليمات الخاصة من غير تكرار */
export function preparationText(
  tests: { fastingHours: number; preparation: string | null }[],
): string {
  const fasting = Math.max(0, ...tests.map((t) => t.fastingHours));
  const special = [
    ...new Set(
      tests
        .map((t) => t.preparation?.trim())
        .filter((p): p is string => !!p && !p.startsWith('مش محتاج') && !p.startsWith('صيام')),
    ),
  ];
  const parts = [
    fasting > 0 ? `صيام ${fasting} ساعة قبل الميعاد (مية بس مسموحة).` : 'مش محتاج صيام.',
  ];
  parts.push(...special);
  const text = parts.join(' ');
  return text.length > MAX_PARAM_LENGTH ? `${text.slice(0, MAX_PARAM_LENGTH - 1)}…` : text;
}
