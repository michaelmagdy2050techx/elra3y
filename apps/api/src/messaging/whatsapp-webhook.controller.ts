import { createHmac, timingSafeEqual } from 'node:crypto';
import { Controller, Get, Headers, HttpCode, Logger, Post, Query, Req } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Request } from 'express';
import { AppError } from '../common/app-error.js';
import { SkipCsrf } from '../common/csrf.js';
import type { Env } from '../config/env.js';
import { InjectEnv } from '../config/config.module.js';
import type { MessageStatus } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

interface MetaStatus {
  id: string;
  status: 'sent' | 'delivered' | 'read' | 'failed';
  timestamp?: string;
  errors?: { code?: number; title?: string; message?: string }[];
}

interface MetaWebhookBody {
  entry?: { changes?: { value?: { statuses?: MetaStatus[] } }[] }[];
}

/** ترتيب الحالات: الحالة عمرها ما ترجع لورا (مثلاً "اتقرت" متتحولش لـ "وصلت") */
const RANK: Record<MessageStatus, number> = {
  QUEUED: 0,
  CANCELLED: 0,
  SENT: 1,
  FAILED: 1,
  DELIVERED: 2,
  READ: 3,
};

const MAP: Record<MetaStatus['status'], MessageStatus> = {
  sent: 'SENT',
  delivered: 'DELIVERED',
  read: 'READ',
  failed: 'FAILED',
};

/** Webhook من Meta بحالة كل رسالة واتساب (sent / delivered / read / failed) */
@ApiExcludeController()
@SkipCsrf()
@Controller('webhooks/whatsapp')
export class WhatsAppWebhookController {
  private readonly logger = new Logger('WhatsAppWebhook');

  constructor(
    private readonly prisma: PrismaService,
    @InjectEnv() private readonly env: Env,
  ) {}

  /** تأكيد الاشتراك وقت إعداد الـ webhook في لوحة Meta */
  @Get()
  verify(
    @Query('hub.mode') mode: string,
    @Query('hub.verify_token') token: string,
    @Query('hub.challenge') challenge: string,
  ): string {
    const expected = this.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN;
    if (mode === 'subscribe' && expected && token === expected) return challenge;
    throw AppError.forbidden();
  }

  @Post()
  @HttpCode(200)
  async receive(
    @Req() req: Request & { rawBody?: Buffer },
    @Headers('x-hub-signature-256') signature: string | undefined,
  ): Promise<{ ok: true }> {
    this.assertSignature(req.rawBody, signature);
    const body = req.body as MetaWebhookBody;
    const statuses = (body.entry ?? []).flatMap((e) =>
      (e.changes ?? []).flatMap((c) => c.value?.statuses ?? []),
    );
    for (const s of statuses) await this.apply(s);
    return { ok: true };
  }

  private assertSignature(raw: Buffer | undefined, signature: string | undefined): void {
    const secret = this.env.WHATSAPP_APP_SECRET;
    if (!secret || !raw || !signature?.startsWith('sha256=')) throw AppError.forbidden();
    const expected = Buffer.from(createHmac('sha256', secret).update(raw).digest('hex'));
    const actual = Buffer.from(signature.slice('sha256='.length));
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
      throw AppError.forbidden();
    }
  }

  private async apply(s: MetaStatus): Promise<void> {
    const next = MAP[s.status];
    if (!next) return;
    const log = await this.prisma.messageLog.findUnique({ where: { providerMessageId: s.id } });
    if (!log) {
      this.logger.debug(`Status for unknown message ${s.id}`);
      return;
    }
    if (RANK[next] < RANK[log.status] || (next === 'FAILED' && RANK[log.status] >= 2)) return;

    const at = s.timestamp ? new Date(Number(s.timestamp) * 1000) : new Date();
    await this.prisma.messageLog.update({
      where: { id: log.id },
      data: {
        status: next,
        ...(next === 'SENT' && !log.sentAt ? { sentAt: at } : {}),
        ...(next === 'DELIVERED' ? { deliveredAt: at } : {}),
        ...(next === 'READ' ? { readAt: at, deliveredAt: log.deliveredAt ?? at } : {}),
        ...(next === 'FAILED'
          ? {
              failedAt: at,
              error: s.errors?.map((e) => `${e.code}: ${e.title ?? e.message}`).join('; ') ?? null,
            }
          : {}),
      },
    });
  }
}
