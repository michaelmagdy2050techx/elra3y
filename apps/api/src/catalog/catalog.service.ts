import { Injectable } from '@nestjs/common';
import { normalizeArabic, slugify } from '@alraei/shared';
import type { LabTestInput, LabTestUpdate, PackageInput } from '@alraei/shared';
import { AppError } from '../common/app-error.js';
import { PrismaService } from '../prisma/prisma.service.js';

const publicTestSelect = {
  id: true,
  slug: true,
  code: true,
  nameAr: true,
  nameEn: true,
  description: true,
  preparation: true,
  fastingHours: true,
  turnaroundHours: true,
  price: true,
  updatedAt: true,
  category: { select: { slug: true, name: true } },
} as const;

/** بيانات الكتالوج اللي بتظهر للموقع العام (التحاليل والباقات الشغالة بس) */
@Injectable()
export class CatalogService {
  constructor(private readonly prisma: PrismaService) {}

  async categories() {
    const rows = await this.prisma.testCategory.findMany({
      orderBy: { order: 'asc' },
      select: {
        slug: true,
        name: true,
        _count: { select: { tests: { where: { isActive: true } } } },
      },
    });
    return rows
      .filter((r) => r._count.tests > 0)
      .map((r) => ({ slug: r.slug, name: r.name, testCount: r._count.tests }));
  }

  /**
   * البحث بيتعمل على الاسم العربي والإنجليزي والكود بعد توحيد الحروف العربية.
   * الكتالوج صغير (مئات التحاليل)، فالبحث في الذاكرة أسرع وأدق من LIKE في قاعدة البيانات.
   */
  async search(q: string | undefined, category: string | undefined, limit: number) {
    const [tests, packages] = await Promise.all([
      this.prisma.labTest.findMany({
        where: { isActive: true, ...(category ? { category: { slug: category } } : {}) },
        select: publicTestSelect,
        orderBy: { nameAr: 'asc' },
      }),
      category
        ? Promise.resolve([])
        : this.prisma.package.findMany({
            where: { isActive: true },
            select: { id: true, slug: true, name: true, tagline: true, price: true },
            orderBy: { order: 'asc' },
          }),
    ]);

    const needle = q ? normalizeArabic(q) : '';
    const score = (fields: string[]): number => {
      if (!needle) return 1;
      const normalized = fields.map(normalizeArabic);
      if (normalized.some((f) => f === needle)) return 3;
      if (normalized.some((f) => f.startsWith(needle) || f.includes(` ${needle}`))) return 2;
      if (normalized.some((f) => f.includes(needle))) return 1;
      return 0;
    };
    const rank = <T>(items: T[], fields: (x: T) => string[]) =>
      items
        .map((item) => ({ item, s: score(fields(item)) }))
        .filter((x) => x.s > 0)
        .sort((a, b) => b.s - a.s)
        .slice(0, limit)
        .map((x) => x.item);

    return {
      tests: rank(tests, (t) => [t.nameAr, t.nameEn, t.code]),
      packages: rank(packages, (p) => [p.name, p.tagline ?? '']),
    };
  }

  async testBySlug(slug: string) {
    const test = await this.prisma.labTest.findFirst({
      where: { slug, isActive: true },
      select: {
        ...publicTestSelect,
        packageItems: {
          where: { package: { isActive: true } },
          select: { package: { select: { slug: true, name: true, price: true } } },
        },
      },
    });
    if (!test) throw AppError.notFound('TEST_NOT_FOUND', 'التحليل ده مش موجود');
    const { packageItems, ...rest } = test;
    return { ...rest, packages: packageItems.map((i) => i.package) };
  }

  async packages() {
    const rows = await this.prisma.package.findMany({
      where: { isActive: true },
      orderBy: { order: 'asc' },
      select: this.packageSelect(),
    });
    return rows.map((p) => this.shapePackage(p));
  }

  async packageBySlug(slug: string) {
    const row = await this.prisma.package.findFirst({
      where: { slug, isActive: true },
      select: { ...this.packageSelect(), description: true },
    });
    if (!row) throw AppError.notFound('PACKAGE_NOT_FOUND', 'الباقة دي مش موجودة');
    return { ...this.shapePackage(row), description: row.description };
  }

  /** الروابط اللي هتدخل في sitemap.xml */
  async sitemap() {
    const [tests, packages] = await Promise.all([
      this.prisma.labTest.findMany({
        where: { isActive: true },
        select: { slug: true, updatedAt: true },
      }),
      this.prisma.package.findMany({
        where: { isActive: true },
        select: { slug: true, updatedAt: true },
      }),
    ]);
    return { tests, packages };
  }

  private packageSelect() {
    return {
      id: true,
      slug: true,
      name: true,
      tagline: true,
      price: true,
      updatedAt: true,
      items: {
        where: { test: { isActive: true } },
        select: {
          test: {
            select: {
              id: true,
              slug: true,
              nameAr: true,
              price: true,
              fastingHours: true,
              turnaroundHours: true,
              preparation: true,
            },
          },
        },
      },
    } as const;
  }

  private shapePackage(p: {
    id: string;
    slug: string;
    name: string;
    tagline: string | null;
    price: number;
    updatedAt: Date;
    items: {
      test: {
        id: string;
        slug: string;
        nameAr: string;
        price: number;
        fastingHours: number;
        turnaroundHours: number;
        preparation: string | null;
      };
    }[];
  }) {
    const tests = p.items.map((i) => i.test);
    const testsTotal = tests.reduce((s, t) => s + t.price, 0);
    return {
      id: p.id,
      slug: p.slug,
      name: p.name,
      tagline: p.tagline,
      price: p.price,
      updatedAt: p.updatedAt,
      /** مجموع أسعار التحاليل لو اتعملت لوحدها (عشان نوضح التوفير) */
      testsTotal,
      savings: Math.max(testsTotal - p.price, 0),
      /** أطول صيام وأطول مدة نتيجة بين التحاليل */
      fastingHours: Math.max(0, ...tests.map((t) => t.fastingHours)),
      turnaroundHours: Math.max(0, ...tests.map((t) => t.turnaroundHours)),
      tests: tests.map(({ id, slug, nameAr, fastingHours, preparation }) => ({
        id,
        slug,
        nameAr,
        fastingHours,
        preparation,
      })),
    };
  }
}

/** slug من الاسم لو الأدمن مكتبوش */
export function resolveSlug(explicit: string | undefined, ...fallbacks: string[]): string {
  const slug = explicit ?? fallbacks.map(slugify).find((s) => s.length >= 2);
  if (!slug) throw AppError.badRequest('SLUG_REQUIRED', 'اكتب رابط (slug) للصفحة');
  return slug;
}

export type { LabTestInput, LabTestUpdate, PackageInput };
