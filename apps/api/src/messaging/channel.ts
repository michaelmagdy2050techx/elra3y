import type { MessageChannel } from '../generated/prisma/client.js';

export interface OutboundMessage {
  to: string;
  templateKey: string;
  /** اسم الـ template المعتمد عند Meta (للواتساب) */
  providerTemplateName: string | null;
  variables: Record<string, string>;
  /** النص بعد تبديل المتغيرات (للـ SMS واللوج) */
  text: string;
}

export interface SendResult {
  providerMessageId: string;
}

/** أي قناة إرسال (واتساب، SMS، إيميل) لازم تطبّق الـ interface ده */
export interface MessageChannelDriver {
  readonly channel: MessageChannel;
  send(message: OutboundMessage): Promise<SendResult>;
}

export const WHATSAPP_DRIVER = Symbol('WHATSAPP_DRIVER');
export const SMS_DRIVER = Symbol('SMS_DRIVER');
