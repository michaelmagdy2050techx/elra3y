import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  branchClosureSchema,
  branchInputSchema,
  branchUpdateSchema,
  homeZoneInputSchema,
  homeZoneUpdateSchema,
  weeklyHoursSchema,
} from '@alraei/shared';
import type { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import type { AuthenticatedStaff } from '../auth/auth.types.js';
import { assertBranchAccess, branchScope } from '../auth/branch-scope.js';
import { CurrentStaff, Roles } from '../auth/guards.js';
import { AppError } from '../common/app-error.js';
import { Meta, type RequestMeta } from '../common/request-meta.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { resolveSlug } from '../catalog/catalog.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

type Out<T extends z.ZodType> = z.output<T>;

const hoursOrder = { orderBy: { weekday: 'asc' as const } };

/** الفروع ومناطق السحب للموقع العام */
@ApiTags('public')
@Controller('public')
export class PublicBranchesController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('branches')
  branches() {
    return this.prisma.branch.findMany({
      where: { isActive: true },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        name: true,
        slug: true,
        address: true,
        phones: true,
        mapUrl: true,
        hours: { select: { weekday: true, opensAt: true, closesAt: true }, ...hoursOrder },
      },
    });
  }

  @Get('home-zones')
  zones() {
    return this.prisma.homeZone.findMany({
      where: { isActive: true, branch: { isActive: true } },
      orderBy: { name: 'asc' },
      select: { id: true, name: true, visitFee: true, branchId: true },
    });
  }
}

/** إدارة الفروع والمناطق: الأدمن لكل الفروع، ومدير الفرع لفرعه بس */
@ApiTags('admin: branches')
@Controller('admin')
export class AdminBranchesController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private log(
    staff: AuthenticatedStaff,
    meta: RequestMeta,
    action: string,
    type: string,
    id: string,
  ) {
    return this.audit.record({
      actorType: 'STAFF',
      actorId: staff.staffId,
      action,
      entityType: type,
      entityId: id,
      meta,
    });
  }

  // ------------------------------------------------------------ الفروع

  @Get('branches')
  @Roles()
  branches(@CurrentStaff() staff: AuthenticatedStaff) {
    const scope = branchScope(staff);
    return this.prisma.branch.findMany({
      where: scope.branchId ? { id: scope.branchId } : {},
      orderBy: { createdAt: 'asc' },
      include: {
        hours: hoursOrder,
        closures: { where: { date: { gte: startOfTodayUtc() } }, orderBy: { date: 'asc' } },
      },
    });
  }

  @Post('branches')
  @Roles('ADMIN')
  async createBranch(
    @Body(new ZodPipe(branchInputSchema)) body: Out<typeof branchInputSchema>,
    @CurrentStaff() staff: AuthenticatedStaff,
    @Meta() meta: RequestMeta,
  ) {
    const row = await this.prisma.branch.create({
      data: { ...body, slug: resolveSlug(body.slug, body.name) },
    });
    await this.log(staff, meta, 'branch.create', 'Branch', row.id);
    return row;
  }

  @Patch('branches/:id')
  @Roles('ADMIN', 'BRANCH_MANAGER')
  async updateBranch(
    @Param('id') id: string,
    @Body(new ZodPipe(branchUpdateSchema)) body: Out<typeof branchUpdateSchema>,
    @CurrentStaff() staff: AuthenticatedStaff,
    @Meta() meta: RequestMeta,
  ) {
    assertBranchAccess(staff, id);
    if (body.isActive !== undefined && staff.role !== 'ADMIN') {
      throw AppError.forbidden('FORBIDDEN', 'قفل أو فتح الفرع من الأدمن بس');
    }
    const row = await this.prisma.branch.update({ where: { id }, data: body });
    await this.log(staff, meta, 'branch.update', 'Branch', id);
    return row;
  }

  /** مواعيد الأسبوع والسعة في الساعة. اليوم اللي مش مكتوب = إجازة أسبوعية */
  @Put('branches/:id/hours')
  @Roles('ADMIN', 'BRANCH_MANAGER')
  async setBranchHours(
    @Param('id') id: string,
    @Body(new ZodPipe(weeklyHoursSchema)) body: Out<typeof weeklyHoursSchema>,
    @CurrentStaff() staff: AuthenticatedStaff,
    @Meta() meta: RequestMeta,
  ) {
    assertBranchAccess(staff, id);
    await this.prisma.branch.findUniqueOrThrow({ where: { id } });
    const hours = await this.prisma.$transaction(async (tx) => {
      await tx.branchHours.deleteMany({ where: { branchId: id } });
      await tx.branchHours.createMany({ data: body.hours.map((h) => ({ ...h, branchId: id })) });
      return tx.branchHours.findMany({ where: { branchId: id }, ...hoursOrder });
    });
    await this.log(staff, meta, 'branch.hours', 'Branch', id);
    return hours;
  }

  @Post('branches/:id/closures')
  @Roles('ADMIN', 'BRANCH_MANAGER')
  async addClosure(
    @Param('id') id: string,
    @Body(new ZodPipe(branchClosureSchema)) body: Out<typeof branchClosureSchema>,
    @CurrentStaff() staff: AuthenticatedStaff,
    @Meta() meta: RequestMeta,
  ) {
    assertBranchAccess(staff, id);
    const row = await this.prisma.branchClosure.create({
      data: { branchId: id, date: new Date(body.date), reason: body.reason ?? null },
    });
    await this.log(staff, meta, 'branch.closure.add', 'Branch', id);
    return row;
  }

  @Delete('branches/:id/closures/:closureId')
  @Roles('ADMIN', 'BRANCH_MANAGER')
  @HttpCode(204)
  async removeClosure(
    @Param('id') id: string,
    @Param('closureId') closureId: string,
    @CurrentStaff() staff: AuthenticatedStaff,
    @Meta() meta: RequestMeta,
  ) {
    assertBranchAccess(staff, id);
    const res = await this.prisma.branchClosure.deleteMany({
      where: { id: closureId, branchId: id },
    });
    if (res.count === 0) throw AppError.notFound();
    await this.log(staff, meta, 'branch.closure.remove', 'Branch', id);
  }

  // ------------------------------------------------------------ مناطق السحب المنزلي

  @Get('home-zones')
  @Roles()
  zones(@CurrentStaff() staff: AuthenticatedStaff) {
    return this.prisma.homeZone.findMany({
      where: branchScope(staff),
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
      include: { hours: hoursOrder },
    });
  }

  @Post('home-zones')
  @Roles('ADMIN', 'BRANCH_MANAGER')
  async createZone(
    @Body(new ZodPipe(homeZoneInputSchema)) body: Out<typeof homeZoneInputSchema>,
    @CurrentStaff() staff: AuthenticatedStaff,
    @Meta() meta: RequestMeta,
  ) {
    assertBranchAccess(staff, body.branchId);
    const row = await this.prisma.homeZone.create({ data: body });
    await this.log(staff, meta, 'zone.create', 'HomeZone', row.id);
    return row;
  }

  @Patch('home-zones/:id')
  @Roles('ADMIN', 'BRANCH_MANAGER')
  async updateZone(
    @Param('id') id: string,
    @Body(new ZodPipe(homeZoneUpdateSchema)) body: Out<typeof homeZoneUpdateSchema>,
    @CurrentStaff() staff: AuthenticatedStaff,
    @Meta() meta: RequestMeta,
  ) {
    await this.zoneForStaff(id, staff);
    const row = await this.prisma.homeZone.update({ where: { id }, data: body });
    await this.log(staff, meta, 'zone.update', 'HomeZone', id);
    return row;
  }

  @Put('home-zones/:id/hours')
  @Roles('ADMIN', 'BRANCH_MANAGER')
  async setZoneHours(
    @Param('id') id: string,
    @Body(new ZodPipe(weeklyHoursSchema)) body: Out<typeof weeklyHoursSchema>,
    @CurrentStaff() staff: AuthenticatedStaff,
    @Meta() meta: RequestMeta,
  ) {
    await this.zoneForStaff(id, staff);
    const hours = await this.prisma.$transaction(async (tx) => {
      await tx.homeZoneHours.deleteMany({ where: { zoneId: id } });
      await tx.homeZoneHours.createMany({ data: body.hours.map((h) => ({ ...h, zoneId: id })) });
      return tx.homeZoneHours.findMany({ where: { zoneId: id }, ...hoursOrder });
    });
    await this.log(staff, meta, 'zone.hours', 'HomeZone', id);
    return hours;
  }

  private async zoneForStaff(id: string, staff: AuthenticatedStaff) {
    const zone = await this.prisma.homeZone.findUnique({ where: { id } });
    if (!zone) throw AppError.notFound();
    assertBranchAccess(staff, zone.branchId);
    return zone;
  }
}

function startOfTodayUtc(): Date {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  return d;
}
