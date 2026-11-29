import { Body, Controller, Get, Param, Patch, Post, Put } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  categoryInputSchema,
  categoryUpdateSchema,
  couponInputSchema,
  couponUpdateSchema,
  labTestInputSchema,
  labTestUpdateSchema,
  packageInputSchema,
  packageUpdateSchema,
  referenceRangesSchema,
} from '@alraei/shared';
import type { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import type { AuthenticatedStaff } from '../auth/auth.types.js';
import { CurrentStaff, Roles } from '../auth/guards.js';
import { AppError } from '../common/app-error.js';
import { Meta, type RequestMeta } from '../common/request-meta.js';
import { ZodPipe } from '../common/zod.pipe.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { resolveSlug } from './catalog.service.js';

type Out<T extends z.ZodType> = z.output<T>;

/** إدارة التحاليل والأقسام والباقات والكوبونات. الأسعار للأدمن بس. */
@ApiTags('admin: catalog')
@Controller('admin')
export class AdminCatalogController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private log(
    staff: AuthenticatedStaff,
    meta: RequestMeta,
    action: string,
    entityType: string,
    entityId: string,
    metadata?: Prisma.InputJsonValue,
  ) {
    return this.audit.record({
      actorType: 'STAFF',
      actorId: staff.staffId,
      action,
      entityType,
      entityId,
      meta,
      metadata,
    });
  }

  // ------------------------------------------------------------ الأقسام

  @Get('categories')
  @Roles()
  categories() {
    return this.prisma.testCategory.findMany({ orderBy: { order: 'asc' } });
  }

  @Post('categories')
  @Roles('ADMIN')
  async createCategory(
    @Body(new ZodPipe(categoryInputSchema)) body: Out<typeof categoryInputSchema>,
    @CurrentStaff() staff: AuthenticatedStaff,
    @Meta() meta: RequestMeta,
  ) {
    const row = await this.prisma.testCategory.create({
      data: { ...body, slug: resolveSlug(body.slug, body.name) },
    });
    await this.log(staff, meta, 'catalog.category.create', 'TestCategory', row.id);
    return row;
  }

  @Patch('categories/:id')
  @Roles('ADMIN')
  async updateCategory(
    @Param('id') id: string,
    @Body(new ZodPipe(categoryUpdateSchema)) body: Out<typeof categoryUpdateSchema>,
    @CurrentStaff() staff: AuthenticatedStaff,
    @Meta() meta: RequestMeta,
  ) {
    const row = await this.prisma.testCategory.update({ where: { id }, data: body });
    await this.log(staff, meta, 'catalog.category.update', 'TestCategory', id);
    return row;
  }

  // ------------------------------------------------------------ التحاليل

  /** كل الموظفين محتاجين يشوفوا الكتالوج (الاستقبال بيحجز للمرضى) */
  @Get('tests')
  @Roles()
  tests() {
    return this.prisma.labTest.findMany({
      orderBy: [{ isActive: 'desc' }, { nameAr: 'asc' }],
      include: { category: true, referenceRanges: true },
    });
  }

  @Get('tests/:id')
  @Roles()
  async test(@Param('id') id: string) {
    const test = await this.prisma.labTest.findUnique({
      where: { id },
      include: { category: true, referenceRanges: true },
    });
    if (!test) throw AppError.notFound();
    return test;
  }

  @Post('tests')
  @Roles('ADMIN')
  async createTest(
    @Body(new ZodPipe(labTestInputSchema)) body: Out<typeof labTestInputSchema>,
    @CurrentStaff() staff: AuthenticatedStaff,
    @Meta() meta: RequestMeta,
  ) {
    const row = await this.prisma.labTest.create({
      data: { ...body, slug: resolveSlug(body.slug, body.nameAr, body.nameEn) },
    });
    await this.log(staff, meta, 'catalog.test.create', 'LabTest', row.id, { price: row.price });
    return row;
  }

  @Patch('tests/:id')
  @Roles('ADMIN')
  async updateTest(
    @Param('id') id: string,
    @Body(new ZodPipe(labTestUpdateSchema)) body: Out<typeof labTestUpdateSchema>,
    @CurrentStaff() staff: AuthenticatedStaff,
    @Meta() meta: RequestMeta,
  ) {
    const before = await this.prisma.labTest.findUnique({ where: { id } });
    if (!before) throw AppError.notFound();
    const row = await this.prisma.labTest.update({ where: { id }, data: body });
    await this.log(staff, meta, 'catalog.test.update', 'LabTest', id, {
      fields: Object.keys(body),
      ...(body.price !== undefined && body.price !== before.price
        ? { price: { from: before.price, to: body.price } }
        : {}),
    });
    return row;
  }

  /** المعدلات الطبيعية: الكيميائي والأدمن. بيستبدل كل المعدلات القديمة بالجديدة. */
  @Put('tests/:id/reference-ranges')
  @Roles('ADMIN', 'CHEMIST')
  async setRanges(
    @Param('id') id: string,
    @Body(new ZodPipe(referenceRangesSchema)) body: Out<typeof referenceRangesSchema>,
    @CurrentStaff() staff: AuthenticatedStaff,
    @Meta() meta: RequestMeta,
  ) {
    const test = await this.prisma.labTest.findUnique({ where: { id } });
    if (!test) throw AppError.notFound();
    const ranges = await this.prisma.$transaction(async (tx) => {
      await tx.referenceRange.deleteMany({ where: { testId: id } });
      await tx.referenceRange.createMany({ data: body.ranges.map((r) => ({ ...r, testId: id })) });
      return tx.referenceRange.findMany({ where: { testId: id } });
    });
    await this.log(staff, meta, 'catalog.test.ranges', 'LabTest', id, {
      count: ranges.length,
    });
    return ranges;
  }

  // ------------------------------------------------------------ الباقات

  @Get('packages')
  @Roles()
  packages() {
    return this.prisma.package.findMany({
      orderBy: [{ isActive: 'desc' }, { order: 'asc' }],
      include: {
        items: { include: { test: { select: { id: true, nameAr: true, price: true } } } },
      },
    });
  }

  @Post('packages')
  @Roles('ADMIN')
  async createPackage(
    @Body(new ZodPipe(packageInputSchema)) body: Out<typeof packageInputSchema>,
    @CurrentStaff() staff: AuthenticatedStaff,
    @Meta() meta: RequestMeta,
  ) {
    const { testIds, ...data } = body;
    await this.assertTestsExist(testIds);
    const row = await this.prisma.package.create({
      data: {
        ...data,
        slug: resolveSlug(data.slug, data.name),
        items: { create: [...new Set(testIds)].map((testId) => ({ testId })) },
      },
      include: { items: true },
    });
    await this.log(staff, meta, 'catalog.package.create', 'Package', row.id, { price: row.price });
    return row;
  }

  @Patch('packages/:id')
  @Roles('ADMIN')
  async updatePackage(
    @Param('id') id: string,
    @Body(new ZodPipe(packageUpdateSchema)) body: Out<typeof packageUpdateSchema>,
    @CurrentStaff() staff: AuthenticatedStaff,
    @Meta() meta: RequestMeta,
  ) {
    const before = await this.prisma.package.findUnique({ where: { id } });
    if (!before) throw AppError.notFound();
    const { testIds, ...data } = body;
    if (testIds) await this.assertTestsExist(testIds);
    const row = await this.prisma.$transaction(async (tx) => {
      if (testIds) {
        await tx.packageItem.deleteMany({ where: { packageId: id } });
        await tx.packageItem.createMany({
          data: [...new Set(testIds)].map((testId) => ({ packageId: id, testId })),
        });
      }
      return tx.package.update({ where: { id }, data, include: { items: true } });
    });
    await this.log(staff, meta, 'catalog.package.update', 'Package', id, {
      fields: Object.keys(body),
      ...(data.price !== undefined && data.price !== before.price
        ? { price: { from: before.price, to: data.price } }
        : {}),
    });
    return row;
  }

  private async assertTestsExist(ids: string[]) {
    const unique = [...new Set(ids)];
    const count = await this.prisma.labTest.count({ where: { id: { in: unique } } });
    if (count !== unique.length) {
      throw AppError.badRequest('UNKNOWN_TEST', 'فيه تحليل في الباقة مش موجود');
    }
  }

  // ------------------------------------------------------------ الكوبونات

  @Get('coupons')
  @Roles('ADMIN')
  coupons() {
    return this.prisma.coupon.findMany({ orderBy: { createdAt: 'desc' } });
  }

  @Post('coupons')
  @Roles('ADMIN')
  async createCoupon(
    @Body(new ZodPipe(couponInputSchema)) body: Out<typeof couponInputSchema>,
    @CurrentStaff() staff: AuthenticatedStaff,
    @Meta() meta: RequestMeta,
  ) {
    const row = await this.prisma.coupon.create({ data: body });
    await this.log(staff, meta, 'catalog.coupon.create', 'Coupon', row.id, { code: row.code });
    return row;
  }

  /** نوع الكوبون وقيمته مبيتغيروش بعد ما يتعمل (عشان الحجوزات القديمة)، الأدمن يعمل كوبون جديد */
  @Patch('coupons/:id')
  @Roles('ADMIN')
  async updateCoupon(
    @Param('id') id: string,
    @Body(new ZodPipe(couponUpdateSchema)) body: Out<typeof couponUpdateSchema>,
    @CurrentStaff() staff: AuthenticatedStaff,
    @Meta() meta: RequestMeta,
  ) {
    const row = await this.prisma.coupon.update({ where: { id }, data: body });
    await this.log(staff, meta, 'catalog.coupon.update', 'Coupon', id, {
      fields: Object.keys(body),
    });
    return row;
  }
}
