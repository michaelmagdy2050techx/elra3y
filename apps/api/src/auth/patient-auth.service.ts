import { randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { CodeSequenceService } from '../common/code-sequence.service.js';
import type { RequestMeta } from '../common/request-meta.js';
import { Prisma } from '../generated/prisma/client.js';
import { MessagingService } from '../messaging/messaging.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { OtpService } from './otp.service.js';
import { SessionService, type IssuedTokens } from './session.service.js';

export const DEFAULT_POLICY_VERSION = '2026-11-v1';

@Injectable()
export class PatientAuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly otp: OtpService,
    private readonly sessions: SessionService,
    private readonly messaging: MessagingService,
    private readonly codes: CodeSequenceService,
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

    const { account, isNewAccount } = await this.findOrCreateAccount(phone);
    await this.ensureDataProcessingConsent(account.id, meta);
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

  private async findOrCreateAccount(phone: string) {
    const existing = await this.prisma.patientAccount.findUnique({ where: { phone } });
    if (existing) return { account: existing, isNewAccount: false };

    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        const account = await this.prisma.$transaction(async (tx) =>
          tx.patientAccount.create({
            data: {
              phone,
              patientCode: await this.codes.nextPatientCode(tx),
              referralCode: randomBytes(4).toString('hex').toUpperCase(),
            },
          }),
        );
        return { account, isNewAccount: true };
      } catch (err) {
        if (!(err instanceof Prisma.PrismaClientKnownRequestError) || err.code !== 'P2002')
          throw err;
        // نفس الرقم اتسجل في طلب تاني في نفس اللحظة، أو كود "هات صاحبك" اتكرر
        const raced = await this.prisma.patientAccount.findUnique({ where: { phone } });
        if (raced) return { account: raced, isNewAccount: false };
      }
    }
    throw new Error('Could not create patient account');
  }

  /** موافقة صريحة ومسجلة على معالجة البيانات (قانون 151 لسنة 2020) */
  private async ensureDataProcessingConsent(accountId: string, meta: RequestMeta): Promise<void> {
    const setting = await this.prisma.setting.findUnique({
      where: { key: 'privacy.policyVersion' },
    });
    const policyVersion =
      typeof setting?.value === 'string' ? setting.value : DEFAULT_POLICY_VERSION;
    const latest = await this.prisma.consent.findFirst({
      where: { accountId, type: 'DATA_PROCESSING' },
      orderBy: { at: 'desc' },
    });
    if (latest?.granted && latest.policyVersion === policyVersion) return;
    await this.prisma.consent.create({
      data: {
        accountId,
        type: 'DATA_PROCESSING',
        granted: true,
        policyVersion,
        ip: meta.ip,
        userAgent: meta.userAgent,
      },
    });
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
