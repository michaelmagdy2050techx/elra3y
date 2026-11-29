import { Inject, Injectable, Logger } from '@nestjs/common';
import type { MessageChannel } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  SMS_DRIVER,
  WHATSAPP_DRIVER,
  type MessageChannelDriver,
  type OutboundMessage,
} from './channel.js';
import { DEFAULT_TEMPLATES, renderTemplate, type TemplateKey } from './default-templates.js';

export interface SendRequest {
  to: string;
  templateKey: TemplateKey;
  variables: Record<string, string>;
  accountId?: string | null;
  bookingId?: string | null;
  /** لو الواتساب فشل، يبعت SMS */
  smsFallback?: boolean;
  /** ميتسجلش في MessageLog بمتغيراته (للـ OTP عشان الكود ميتخزنش) */
  redactVariables?: boolean;
}

export interface SendOutcome {
  channel: MessageChannel;
  messageLogId: string;
  ok: boolean;
}

@Injectable()
export class MessagingService {
  private readonly logger = new Logger('Messaging');

  constructor(
    private readonly prisma: PrismaService,
    @Inject(WHATSAPP_DRIVER) private readonly whatsapp: MessageChannelDriver,
    @Inject(SMS_DRIVER) private readonly sms: MessageChannelDriver,
  ) {}

  async send(req: SendRequest): Promise<SendOutcome> {
    const message = await this.buildMessage(req);
    const first = await this.sendVia(this.whatsapp, message, req);
    if (first.ok || !req.smsFallback) return first;
    this.logger.warn(`WhatsApp failed for ${req.templateKey}, falling back to SMS`);
    return this.sendVia(this.sms, message, req);
  }

  private async buildMessage(req: SendRequest): Promise<OutboundMessage> {
    const stored = await this.prisma.messageTemplate.findUnique({
      where: { key_locale: { key: req.templateKey, locale: 'ar' } },
    });
    const fallback = DEFAULT_TEMPLATES.find((t) => t.key === req.templateKey);
    const body = stored?.body ?? fallback?.body ?? '';
    return {
      to: req.to,
      templateKey: req.templateKey,
      providerTemplateName: stored?.providerTemplateName ?? fallback?.providerTemplateName ?? null,
      variables: req.variables,
      text: renderTemplate(body, req.variables),
    };
  }

  private async sendVia(
    driver: MessageChannelDriver,
    message: OutboundMessage,
    req: SendRequest,
  ): Promise<SendOutcome> {
    const log = await this.prisma.messageLog.create({
      data: {
        channel: driver.channel,
        templateKey: message.templateKey,
        to: message.to,
        accountId: req.accountId ?? null,
        bookingId: req.bookingId ?? null,
        variables: req.redactVariables ? { redacted: true } : message.variables,
        attempts: 1,
      },
    });
    try {
      const { providerMessageId } = await driver.send(message);
      await this.prisma.messageLog.update({
        where: { id: log.id },
        data: { status: 'SENT', providerMessageId, sentAt: new Date() },
      });
      return { channel: driver.channel, messageLogId: log.id, ok: true };
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      await this.prisma.messageLog.update({
        where: { id: log.id },
        data: { status: 'FAILED', error: error.slice(0, 1000), failedAt: new Date() },
      });
      return { channel: driver.channel, messageLogId: log.id, ok: false };
    }
  }
}
