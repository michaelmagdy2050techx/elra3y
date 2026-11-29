import { Inject, Injectable, Logger } from '@nestjs/common';
import type { MessageChannel, MessageLog, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  SMS_DRIVER,
  WHATSAPP_DRIVER,
  type MessageChannelDriver,
  type OutboundMessage,
} from './channel.js';
import { DEFAULT_TEMPLATES, renderTemplate, type TemplateKey } from './default-templates.js';
import { MessageQueue } from './message.queue.js';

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

export interface EnqueueOptions {
  /** ميعاد الإرسال (للتذكيرات). لو فاضي بيتبعت فوراً */
  sendAt?: Date;
  /** id ثابت عشان نقدر نلغي الرسالة المجدولة بعدين، ومتتكررش */
  jobId?: string;
}

export interface SendOutcome {
  channel: MessageChannel;
  messageLogId: string;
  ok: boolean;
}

interface StoredRequest {
  smsFallback: boolean;
  variables: Record<string, string>;
}

@Injectable()
export class MessagingService {
  private readonly logger = new Logger('Messaging');

  constructor(
    private readonly prisma: PrismaService,
    private readonly queue: MessageQueue,
    @Inject(WHATSAPP_DRIVER) private readonly whatsapp: MessageChannelDriver,
    @Inject(SMS_DRIVER) private readonly sms: MessageChannelDriver,
  ) {}

  /**
   * إرسال فوري من غير طابور. للـ OTP بس: المستخدم مستنيه دلوقتي،
   * والكود مينفعش يتخزن في Redis ولا في قاعدة البيانات.
   */
  async sendNow(req: SendRequest): Promise<SendOutcome> {
    const message = await this.buildMessage(req.to, req.templateKey, req.variables);
    const first = await this.sendDirect(this.whatsapp, message, req);
    if (first.ok || !req.smsFallback) return first;
    this.logger.warn(`WhatsApp failed for ${req.templateKey}, falling back to SMS`);
    return this.sendDirect(this.sms, message, req);
  }

  /** بيسجل الرسالة ويحطها في الطابور. الـ worker بيبعتها ويعيد المحاولة لو فشلت. */
  async enqueue(req: SendRequest, options: EnqueueOptions = {}): Promise<MessageLog> {
    if (req.redactVariables) {
      throw new Error('Redacted messages must use sendNow(); the queue needs the variables');
    }
    const log = await this.prisma.messageLog.create({
      data: {
        channel: 'WHATSAPP',
        templateKey: req.templateKey,
        to: req.to,
        accountId: req.accountId ?? null,
        bookingId: req.bookingId ?? null,
        variables: { variables: req.variables, smsFallback: req.smsFallback ?? true },
        scheduledFor: options.sendAt ?? null,
      },
    });
    await this.queue.add(log.id, {
      jobId: options.jobId,
      delayMs: options.sendAt ? Math.max(options.sendAt.getTime() - Date.now(), 0) : 0,
    });
    return log;
  }

  /** بيلغي رسالة مجدولة لسه متبعتتش */
  async cancelScheduled(jobId: string): Promise<boolean> {
    const messageLogId = await this.queue.remove(jobId);
    if (!messageLogId) return false;
    const res = await this.prisma.messageLog.updateMany({
      where: { id: messageLogId, status: 'QUEUED' },
      data: { status: 'CANCELLED' },
    });
    return res.count > 0;
  }

  /**
   * بيتنادى من الـ worker. لو الإرسال فشل بيرمي exception عشان BullMQ يعيد المحاولة،
   * وفي آخر محاولة بيعلّم الرسالة FAILED ويحوّلها SMS لو مسموح.
   */
  async deliverQueued(messageLogId: string, isFinalAttempt: boolean): Promise<void> {
    const log = await this.prisma.messageLog.findUnique({ where: { id: messageLogId } });
    if (!log || log.status !== 'QUEUED') return; // اتبعتت قبل كده أو اتلغت

    const stored = log.variables as unknown as StoredRequest;
    const message = await this.buildMessage(
      log.to,
      log.templateKey as TemplateKey,
      stored.variables,
    );
    const driver = log.channel === 'SMS' ? this.sms : this.whatsapp;
    try {
      const { providerMessageId } = await driver.send(message);
      await this.prisma.messageLog.update({
        where: { id: log.id },
        data: {
          status: 'SENT',
          providerMessageId,
          sentAt: new Date(),
          attempts: { increment: 1 },
          error: null,
        },
      });
    } catch (err) {
      const error = (err instanceof Error ? err.message : String(err)).slice(0, 1000);
      await this.prisma.messageLog.update({
        where: { id: log.id },
        data: {
          attempts: { increment: 1 },
          error,
          ...(isFinalAttempt ? { status: 'FAILED', failedAt: new Date() } : {}),
        },
      });
      if (!isFinalAttempt) throw err;

      if (log.channel === 'WHATSAPP' && stored.smsFallback) {
        this.logger.warn(`WhatsApp failed for message ${log.id}, falling back to SMS`);
        const smsLog = await this.prisma.messageLog.create({
          data: {
            channel: 'SMS',
            templateKey: log.templateKey,
            to: log.to,
            accountId: log.accountId,
            bookingId: log.bookingId,
            variables: log.variables as Prisma.InputJsonValue,
          },
        });
        await this.queue.add(smsLog.id, {});
      }
    }
  }

  private async buildMessage(
    to: string,
    templateKey: TemplateKey,
    variables: Record<string, string>,
  ): Promise<OutboundMessage> {
    const stored = await this.prisma.messageTemplate.findUnique({
      where: { key_locale: { key: templateKey, locale: 'ar' } },
    });
    const fallback = DEFAULT_TEMPLATES.find((t) => t.key === templateKey);
    const body = stored?.body ?? fallback?.body ?? '';
    return {
      to,
      templateKey,
      providerTemplateName: stored?.providerTemplateName ?? fallback?.providerTemplateName ?? null,
      variables,
      text: renderTemplate(body, variables),
    };
  }

  private async sendDirect(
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
        variables: req.redactVariables ? { redacted: true } : { variables: message.variables },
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
