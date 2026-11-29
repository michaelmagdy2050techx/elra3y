import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { RequestMeta } from '../common/request-meta.js';
import { MessagingService } from '../messaging/messaging.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { OtpService } from './otp.service.js';
import { PatientAccountsService } from './patient-accounts.service.js';
import { SessionService, type IssuedTokens } from './session.service.js';

@Injectable()
export class PatientAuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly otp: OtpService,
    private readonly sessions: SessionService,
    private readonly messaging: MessagingService,
    private readonly accounts: PatientAccountsService,
    private readonly audit: AuditService,
  ) {}

  /** بيبعت كود دخول. الرد واحد سواء الرقم متسجل ولا لأ، عشان محدش يعرف مين عنده حساب. */
  async requestOtp(phone: string, meta: RequestMeta): Promise<{ expiresInSeconds: number }> {
    const { code } = await this.otp.issue({
      target: phone,
      purpose: 'PATIENT_LOGIN',
      channel: 'WHATSAPP',
      ip: meta.ip,
    });
    await this.messaging.sendNow({
      to: phone,
      templateKey: 'otp',
      variables: { code, minutes: String(Math.round(this.otp.ttlSeconds / 60)) },
      smsFallback: true,
      redactVariables: true,
    });
    return { expiresInSeconds: this.otp.ttlSeconds };
  }

  async verifyOtp(
    phone: string,
    code: string,
    meta: RequestMeta,
  ): Promise<{ tokens: IssuedTokens; accountId: string; isNewAccount: boolean }> {
    await this.otp.verifyLatest(phone, 'PATIENT_LOGIN', code);

    const { account, isNewAccount } = await this.accounts.findOrCreateByPhone(phone);
    await this.accounts.ensureDataProcessingConsent(account.id, meta);
    await this.prisma.patientAccount.update({
      where: { id: account.id },
      data: { lastLoginAt: new Date() },
    });

    const tokens = await this.sessions.create('patient', account.id, meta);
    await this.audit.record({
      actorType: 'PATIENT',
      actorId: account.id,
      action: 'auth.patient.login',
      entityType: 'PatientAccount',
      entityId: account.id,
      meta,
      metadata: { isNewAccount },
    });
    return { tokens, accountId: account.id, isNewAccount };
  }

  async me(accountId: string) {
    return this.prisma.patientAccount.findUniqueOrThrow({
      where: { id: accountId },
      select: {
        id: true,
        phone: true,
        patientCode: true,
        referralCode: true,
        profiles: {
          where: { isActive: true },
          select: { id: true, fullName: true, relation: true, birthDate: true, sex: true },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
  }
}
