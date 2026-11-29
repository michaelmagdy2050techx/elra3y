import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import type { MessageChannel } from '../generated/prisma/client.js';
import type { MessageChannelDriver, OutboundMessage, SendResult } from './channel.js';

export interface OutboxEntry extends OutboundMessage {
  channel: MessageChannel;
  providerMessageId: string;
  at: Date;
}

/** آخر الرسايل اللي اتبعتت بالـ driver الوهمي (للتطوير والاختبارات) */
@Injectable()
export class MessageOutbox {
  private readonly entries: OutboxEntry[] = [];

  push(entry: OutboxEntry): void {
    this.entries.push(entry);
    if (this.entries.length > 500) this.entries.shift();
  }

  all(): readonly OutboxEntry[] {
    return this.entries;
  }

  lastTo(to: string, templateKey?: string): OutboxEntry | undefined {
    return [...this.entries]
      .reverse()
      .find((e) => e.to === to && (!templateKey || e.templateKey === templateKey));
  }

  clear(): void {
    this.entries.length = 0;
  }
}

/** Driver وهمي: بيكتب الرسالة في اللوج بدل ما يبعتها فعلاً */
export class LogChannelDriver implements MessageChannelDriver {
  private readonly logger: Logger;

  constructor(
    readonly channel: MessageChannel,
    private readonly outbox: MessageOutbox,
  ) {
    this.logger = new Logger(`${channel}(log)`);
  }

  async send(message: OutboundMessage): Promise<SendResult> {
    const providerMessageId = `log-${randomUUID()}`;
    this.outbox.push({ ...message, channel: this.channel, providerMessageId, at: new Date() });
    this.logger.log(`→ ${message.to} [${message.templateKey}] ${message.text}`);
    return { providerMessageId };
  }
}
