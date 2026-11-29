import { Injectable } from '@nestjs/common';
import type { BookingItemInput } from '@alraei/shared';
import { AppError } from '../common/app-error.js';
import type { Coupon } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

export interface QuoteLine {
  type: 'test' | 'package';
  id: string;
  name: string;
  price: number;
  testIds: string[];
}

export type CouponStatus = 'APPLIED' | 'INVALID' | 'EXPIRED' | 'EXHAUSTED' | 'MIN_SUBTOTAL';

export interface Quote {
  lines: QuoteLine[];
  /** تحاليل اتشالت لأنها موجودة أصلاً في باقة مختارة */
  removedDuplicates: string[];
  subtotal: number;
  visitFee: number;
  discount: number;
  total: number;
  coupon: { code: string; status: CouponStatus; message: string } | null;
  couponId: string | null;
  preparation: { fastingHours: number; instructions: string[] };
  turnaroundHours: number;
}

const COUPON_MESSAGES: Record<CouponStatus, string> = {
  APPLIED: 'تم تطبيق كود الخصم',
  INVALID: 'كود الخصم ده مش صحيح',
  EXPIRED: 'كود الخصم ده انتهى',
  EXHAUSTED: 'كود الخصم ده خلص',
  MIN_SUBTOTAL: 'كود الخصم ده محتاج إجمالي أكبر',
};

/** حساب السعر: التحاليل والباقات، ورسوم الزيارة المنزلية، وكود الخصم */
@Injectable()
export class PricingService {
  constructor(private readonly prisma: PrismaService) {}

  async quote(input: {
    items: BookingItemInput[];
    zoneId?: string | null;
    couponCode?: string;
    now?: Date;
  }): Promise<Quote> {
    const testIds = [...new Set(input.items.filter((i) => i.type === 'test').map((i) => i.id))];
    const packageIds = [
      ...new Set(input.items.filter((i) => i.type === 'package').map((i) => i.id)),
    ];

    const [tests, packages] = await Promise.all([
      this.prisma.labTest.findMany({ where: { id: { in: testIds }, isActive: true } }),
      this.prisma.package.findMany({
        where: { id: { in: packageIds }, isActive: true },
        include: { items: { include: { test: true } } },
      }),
    ]);
    if (tests.length !== testIds.length || packages.length !== packageIds.length) {
      throw AppError.badRequest('ITEM_UNAVAILABLE', 'فيه تحليل أو باقة مبقتش متاحة. حدّث الصفحة.');
    }

    const inPackages = new Set(packages.flatMap((p) => p.items.map((i) => i.testId)));
    const lines: QuoteLine[] = [
      ...packages.map((p) => ({
        type: 'package' as const,
        id: p.id,
        name: p.name,
        price: p.price,
        testIds: p.items.map((i) => i.testId),
      })),
      ...tests
        .filter((t) => !inPackages.has(t.id))
        .map((t) => ({
          type: 'test' as const,
          id: t.id,
          name: t.nameAr,
          price: t.price,
          testIds: [t.id],
        })),
    ];
    const removedDuplicates = tests.filter((t) => inPackages.has(t.id)).map((t) => t.nameAr);

    const allTests = [...tests, ...packages.flatMap((p) => p.items.map((i) => i.test))];
    const fastingHours = Math.max(0, ...allTests.map((t) => t.fastingHours));
    const instructions = [
      ...new Set(allTests.map((t) => t.preparation?.trim()).filter((p): p is string => !!p)),
    ].filter((p) => !p.startsWith('مش محتاج'));
    const turnaroundHours = Math.max(0, ...allTests.map((t) => t.turnaroundHours));

    const subtotal = lines.reduce((s, l) => s + l.price, 0);
    let visitFee = 0;
    if (input.zoneId) {
      const zone = await this.prisma.homeZone.findFirst({
        where: { id: input.zoneId, isActive: true },
      });
      if (!zone)
        throw AppError.badRequest('LOCATION_UNAVAILABLE', 'المنطقة دي مش متاحة للسحب من البيت');
      visitFee = zone.visitFee;
    }

    let discount = 0;
    let coupon: Quote['coupon'] = null;
    let couponId: string | null = null;
    if (input.couponCode) {
      const row = await this.prisma.coupon.findUnique({ where: { code: input.couponCode } });
      const status = couponStatus(row, subtotal, input.now ?? new Date());
      coupon = { code: input.couponCode, status, message: COUPON_MESSAGES[status] };
      if (status === 'APPLIED' && row) {
        discount = discountFor(row, subtotal);
        couponId = row.id;
      }
    }

    return {
      lines,
      removedDuplicates,
      subtotal,
      visitFee,
      discount,
      total: subtotal - discount + visitFee,
      coupon,
      couponId,
      preparation: { fastingHours, instructions },
      turnaroundHours,
    };
  }
}

export function couponStatus(coupon: Coupon | null, subtotal: number, now: Date): CouponStatus {
  if (!coupon || !coupon.isActive) return 'INVALID';
  if (coupon.expiresAt && coupon.expiresAt <= now) return 'EXPIRED';
  if (coupon.maxUses !== null && coupon.usedCount >= coupon.maxUses) return 'EXHAUSTED';
  if (coupon.minSubtotal !== null && subtotal < coupon.minSubtotal) return 'MIN_SUBTOTAL';
  return 'APPLIED';
}

/** الخصم على التحاليل بس (مش على رسوم الزيارة)، ومبيزيدش عن الإجمالي */
export function discountFor(coupon: Pick<Coupon, 'type' | 'value'>, subtotal: number): number {
  const raw =
    coupon.type === 'PERCENT' ? Math.round((subtotal * coupon.value) / 100) : coupon.value;
  return Math.min(raw, subtotal);
}
