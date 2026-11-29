import { Injectable } from '@nestjs/common';
import { addDays, fromZoned, LAB_TIMEZONE, toZoned } from '@alraei/shared';
import { AppError } from '../common/app-error.js';
import type { LocationType, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SettingsService } from '../settings/settings.service.js';

export interface Slot {
  startsAt: string;
  /** "09:00" بتوقيت القاهرة */
  time: string;
  remaining: number;
}

export interface DayAvailability {
  date: string;
  weekday: number;
  closed: boolean;
  slots: Slot[];
}

interface HoursRow {
  weekday: number;
  opensAt: string;
  closesAt: string;
  capacityPerHour: number;
}

export interface ResolvedLocation {
  type: LocationType;
  /** "branch:<id>" أو "zone:<id>" */
  key: string;
  branchId: string;
  zoneId: string | null;
  hours: HoursRow[];
}

/**
 * المواعيد المتاحة: كل ساعة من مواعيد الفرع (أو المنطقة) ليها سعة،
 * والمواعيد المليانة أو اللي فاتت أو في أيام الإجازة مبتظهرش.
 */
@Injectable()
export class AvailabilityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
  ) {}

  async resolveLocation(type: LocationType, id: string): Promise<ResolvedLocation> {
    if (type === 'BRANCH') {
      const branch = await this.prisma.branch.findFirst({
        where: { id, isActive: true },
        include: { hours: true },
      });
      if (!branch) throw AppError.badRequest('LOCATION_UNAVAILABLE', 'الفرع ده مش متاح');
      return { type, key: `branch:${id}`, branchId: id, zoneId: null, hours: branch.hours };
    }
    const zone = await this.prisma.homeZone.findFirst({
      where: { id, isActive: true, branch: { isActive: true } },
      include: { hours: true },
    });
    if (!zone)
      throw AppError.badRequest('LOCATION_UNAVAILABLE', 'المنطقة دي مش متاحة للسحب من البيت');
    return { type, key: `zone:${id}`, branchId: zone.branchId, zoneId: id, hours: zone.hours };
  }

  async days(
    type: LocationType,
    id: string,
    from: string | undefined,
    count: number,
  ): Promise<DayAvailability[]> {
    const location = await this.resolveLocation(type, id);
    const now = new Date();
    const today = toZoned(now).date;
    const maxDaysAhead = await this.settings.get('booking.maxDaysAhead');
    const lastDay = addDays(today, maxDaysAhead);
    const start = from && from > today ? from : today;

    const dates: string[] = [];
    for (let i = 0; i < count; i++) {
      const d = addDays(start, i);
      if (d > lastDay) break;
      dates.push(d);
    }
    if (dates.length === 0) return [];

    const [closures, usage, minLead] = await Promise.all([
      this.prisma.branchClosure.findMany({
        where: {
          branchId: location.branchId,
          date: { gte: new Date(dates[0]!), lte: new Date(dates[dates.length - 1]!) },
        },
      }),
      this.prisma.slotUsage.findMany({
        where: {
          locationKey: location.key,
          startsAt: {
            gte: fromZoned(dates[0]!, '00:00'),
            lt: fromZoned(addDays(dates[dates.length - 1]!, 1), '00:00'),
          },
        },
      }),
      this.settings.get('booking.minLeadMinutes'),
    ]);
    const closed = new Set(closures.map((c) => c.date.toISOString().slice(0, 10)));
    const booked = new Map(usage.map((u) => [u.startsAt.getTime(), u.booked]));
    const earliest = now.getTime() + minLead * 60_000;

    return dates.map((date) => {
      const weekday = toZoned(fromZoned(date, '12:00')).weekday;
      const hours = location.hours.find((h) => h.weekday === weekday);
      if (!hours || closed.has(date)) return { date, weekday, closed: true, slots: [] };
      const slots: Slot[] = [];
      for (const time of hourlyStarts(hours.opensAt, hours.closesAt)) {
        const startsAt = fromZoned(date, time);
        if (startsAt.getTime() < earliest) continue;
        const remaining = hours.capacityPerHour - (booked.get(startsAt.getTime()) ?? 0);
        if (remaining <= 0) continue;
        slots.push({ startsAt: startsAt.toISOString(), time, remaining });
      }
      return { date, weekday, closed: false, slots };
    });
  }

  /** بيتأكد إن الميعاد ده من المواعيد المتاحة فعلاً، وبيرجع سعة الساعة دي */
  async assertBookable(location: ResolvedLocation, slotStart: Date): Promise<number> {
    const { date, time } = toZoned(slotStart, LAB_TIMEZONE);
    const day = (await this.days(location.type, location.zoneId ?? location.branchId, date, 1))[0];
    const slot = day?.slots.find((s) => s.startsAt === slotStart.toISOString());
    if (!day || !slot) {
      throw new AppError(409, 'SLOT_UNAVAILABLE', `الميعاد ${time} مبقاش متاح. اختار ميعاد تاني.`);
    }
    const hours = location.hours.find((h) => h.weekday === day.weekday)!;
    return hours.capacityPerHour;
  }

  /**
   * بيحجز مكان في الساعة دي. الزيادة بتحصل بـ UPDATE مشروط في Postgres،
   * فلو اتنين حجزوا آخر مكان في نفس اللحظة، واحد بس اللي بينجح.
   */
  async reserve(
    tx: Prisma.TransactionClient,
    locationKey: string,
    startsAt: Date,
    capacity: number,
  ) {
    await tx.$executeRaw`
      INSERT INTO "SlotUsage" (id, "locationKey", "startsAt", booked)
      VALUES (${`su_${locationKey}_${startsAt.getTime()}`}, ${locationKey}, ${startsAt}, 0)
      ON CONFLICT ("locationKey", "startsAt") DO NOTHING`;
    const updated = await tx.$executeRaw`
      UPDATE "SlotUsage" SET booked = booked + 1
      WHERE "locationKey" = ${locationKey} AND "startsAt" = ${startsAt} AND booked < ${capacity}`;
    if (updated === 0) {
      throw new AppError(409, 'SLOT_FULL', 'الميعاد ده اتحجز حالاً. اختار ميعاد تاني.');
    }
  }

  async release(tx: Prisma.TransactionClient, locationKey: string, startsAt: Date) {
    await tx.$executeRaw`
      UPDATE "SlotUsage" SET booked = GREATEST(booked - 1, 0)
      WHERE "locationKey" = ${locationKey} AND "startsAt" = ${startsAt}`;
  }
}

/** بدايات الساعات: من 08:00 لـ 22:00 = 08:00 ... 21:00 */
export function hourlyStarts(opensAt: string, closesAt: string): string[] {
  const toMin = (t: string) => {
    const [h, m] = t.split(':').map(Number) as [number, number];
    return h * 60 + m;
  };
  const out: string[] = [];
  for (let m = toMin(opensAt); m + 60 <= toMin(closesAt); m += 60) {
    out.push(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
  }
  return out;
}

export function locationKeyOf(booking: {
  locationType: LocationType;
  branchId: string;
  zoneId: string | null;
}) {
  return booking.locationType === 'HOME' ? `zone:${booking.zoneId}` : `branch:${booking.branchId}`;
}
