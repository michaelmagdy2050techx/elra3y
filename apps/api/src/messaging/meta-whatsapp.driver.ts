import { Logger } from '@nestjs/common';
import type { MessageChannelDriver, OutboundMessage, SendResult } from './channel.js';

export interface MetaWhatsAppConfig {
  phoneNumberId: string;
  accessToken: string;
  apiVersion: string;
  language: string;
}

type FetchFn = typeof fetch;

interface MetaTemplatePayload {
  messaging_product: 'whatsapp';
  to: string;
  type: 'template';
  template: {
    name: string;
    language: { code: string };
    components: unknown[];
  };
}

/**
 * WhatsApp Cloud API من Meta. كل الرسايل templates معتمدة من Meta:
 * - templates الخدمة بمتغيرات بالاسم (named parameters) بنفس أسماء متغيراتنا، مثلاً {{name}} و {{code}}
 * - template الـ OTP من نوع Authentication: الكود في الـ body وفي زرار النسخ
 */
export class MetaWhatsAppDriver implements MessageChannelDriver {
  readonly channel = 'WHATSAPP' as const;
  private readonly logger = new Logger('WHATSAPP(meta)');

  constructor(
    private readonly config: MetaWhatsAppConfig,
    private readonly fetchFn: FetchFn = fetch,
  ) {}

  buildPayload(message: OutboundMessage): MetaTemplatePayload {
    if (!message.providerTemplateName) {
      throw new Error(`No approved Meta template configured for "${message.templateKey}"`);
    }
    const to = message.to.replace(/^\+/, '');
    let components: unknown[];
    if (message.templateKey === 'otp') {
      const code = message.variables['code'] ?? '';
      components = [
        { type: 'body', parameters: [{ type: 'text', text: code }] },
        { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: code }] },
      ];
    } else {
      components = [
        {
          type: 'body',
          parameters: Object.entries(message.variables).map(([name, text]) => ({
            type: 'text',
            parameter_name: name,
            text,
          })),
        },
      ];
    }
    return {
      messaging_product: 'whatsapp',
      to,
      type: 'template',
      template: {
        name: message.providerTemplateName,
        language: { code: this.config.language },
        components,
      },
    };
  }

  async send(message: OutboundMessage): Promise<SendResult> {
    const url = `https://graph.facebook.com/${this.config.apiVersion}/${this.config.phoneNumberId}/messages`;
    const res = await this.fetchFn(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.config.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(this.buildPayload(message)),
      signal: AbortSignal.timeout(15_000),
    });
    const body = (await res.json().catch(() => ({}))) as {
      messages?: { id: string }[];
      error?: { message?: string; code?: number };
    };
    if (!res.ok || !body.messages?.[0]?.id) {
      const reason = body.error
        ? `${body.error.code}: ${body.error.message}`
        : `HTTP ${res.status}`;
      this.logger.warn(`Send failed (${message.templateKey}): ${reason}`);
      throw new Error(`WhatsApp Cloud API error ${reason}`);
    }
    return { providerMessageId: body.messages[0].id };
  }
}
