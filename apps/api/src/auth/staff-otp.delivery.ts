import { Injectable, Logger } from '@nestjs/common';
import { AppError } from '../common/app-error.js';
import type { Env } from '../config/env.js';
import { InjectEnv } from '../config/config.module.js';
import { MessageOutbox } from '../messaging/log.driver.js';
import { MessagingService } from '../messaging/messaging.service.js';

export interface StaffOtpRecipient {
  id: string;
  email: string;
  phone: string | null;
}

/**
 * توصيل كود الخطوة التانية للموظف. الطريقة بتتحدد من STAFF_OTP_DRIVER:
 * - log: بيكتب الكود في اللوج (تطوير بس، ممنوع في production)
 * - whatsapp: بيبعته على واتساب الموظف
 */
@Injectable()
export class StaffOtpDelivery {
  private readonly logger = new Logger('StaffOtp(log)');

  constructor(
    @InjectEnv() private readonly env: Env,
    private readonly messaging: MessagingService,
    private readonly outbox: MessageOutbox,
  ) {}

  async deliver(staff: StaffOtpRecipient, code: string, minutes: number): Promise<void> {
    if (this.env.STAFF_OTP_DRIVER === 'log') {
      this.logger.log(`→ ${staff.email} code ${code}`);
      this.outbox.push({
        channel: 'EMAIL',
        to: staff.email,
        templateKey: 'otp',
        providerTemplateName: null,
        variables: { code, minutes: String(minutes) },
        text: code,
        providerMessageId: 'log',
        at: new Date(),
      });
      return;
    }
    if (!staff.phone) {
      throw AppError.badRequest(
        'STAFF_PHONE_MISSING',
        'مفيش رقم موبايل متسجل للحساب ده. كلم الأدمن.',
      );
    }
    await this.messaging.sendNow({
      to: staff.phone,
      templateKey: 'otp',
      variables: { code, minutes: String(minutes) },
      smsFallback: true,
      redactVariables: true,
    });
  }
}
