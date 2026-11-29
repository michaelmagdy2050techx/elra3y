import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { catalogSearchSchema } from '@alraei/shared';
import { Meta, type RequestMeta } from '../common/request-meta.js';
import { RateLimitService } from '../common/rate-limit.service.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { CatalogService } from './catalog.service.js';

/** بيانات الموقع العام: من غير تسجيل دخول */
@ApiTags('public')
@Controller('public')
export class PublicCatalogController {
  constructor(
    private readonly catalog: CatalogService,
    private readonly settings: SettingsService,
    private readonly prisma: PrismaService,
    private readonly rateLimit: RateLimitService,
  ) {}

  @Get('categories')
  categories() {
    return this.catalog.categories();
  }

  @Get('tests')
  async search(
    @Query(new ZodPipe(catalogSearchSchema))
    query: { q?: string; category?: string; limit: number },
    @Meta() meta: RequestMeta,
  ) {
    if (meta.ip) await this.rateLimit.consume(`search:${meta.ip}`, 60, 60);
    return this.catalog.search(query.q, query.category, query.limit);
  }

  @Get('tests/:slug')
  test(@Param('slug') slug: string) {
    return this.catalog.testBySlug(slug);
  }

  @Get('packages')
  packages() {
    return this.catalog.packages();
  }

  @Get('packages/:slug')
  package(@Param('slug') slug: string) {
    return this.catalog.packageBySlug(slug);
  }

  @Get('sitemap')
  sitemap() {
    return this.catalog.sitemap();
  }

  @Get('settings')
  publicSettings() {
    return this.settings.getPublic();
  }

  /**
   * التقييمات اللي الأدمن وافق عليها بس، وبشرط إن المريض موافق على النشر
   * (آخر موافقة متسجلة ليه من نوع TESTIMONIAL_PUBLISH).
   */
  @Get('testimonials')
  async testimonials() {
    const approved = await this.prisma.testimonial.findMany({
      where: { status: 'APPROVED' },
      orderBy: { reviewedAt: 'desc' },
      take: 30,
      select: { id: true, accountId: true, displayName: true, rating: true, body: true },
    });
    const accountIds = [...new Set(approved.flatMap((t) => (t.accountId ? [t.accountId] : [])))];
    const consents = await this.prisma.consent.findMany({
      where: { accountId: { in: accountIds }, type: 'TESTIMONIAL_PUBLISH' },
      orderBy: { at: 'desc' },
      distinct: ['accountId'],
      select: { accountId: true, granted: true },
    });
    const allowed = new Set(consents.filter((c) => c.granted).map((c) => c.accountId));
    return approved
      .filter((t) => t.accountId === null || allowed.has(t.accountId))
      .slice(0, 12)
      .map(({ id, displayName, rating, body }) => ({ id, displayName, rating, body }));
  }
}
