import { randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { CodeSequenceService } from '../common/code-sequence.service.js';
import type { RequestMeta } from '../common/request-meta.js';
import { Prisma, type ConsentType, type PatientAccount } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SettingsService } from '../settings/settings.service.js';

/** إنشاء حسابات المرضى وتسجيل موافقاتهم (مشترك بين الدخول والحجز) */
@Injectable()
export class PatientAccountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly codes: CodeSequenceService,
    private readonly settings: SettingsService,
  ) {}

  async findOrCreateByPhone(
    phone: string,
  ): Promise<{ account: PatientAccount; isNewAccount: boolean }> {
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

  /** آخر قرار متسجل للمريض في نوع موافقة معين */
  async currentConsent(accountId: string, type: ConsentType) {
    return this.prisma.consent.findFirst({
      where: { accountId, type },
      orderBy: { at: 'desc' },
    });
  }

  /** موافقة صريحة ومسجلة على معالجة البيانات (قانون 151 لسنة 2020) */
  async ensureDataProcessingConsent(accountId: string, meta: RequestMeta): Promise<void> {
    const policyVersion = await this.settings.get('privacy.policyVersion');
    const latest = await this.currentConsent(accountId, 'DATA_PROCESSING');
    if (latest?.granted && latest.policyVersion === policyVersion) return;
    await this.recordConsent(accountId, 'DATA_PROCESSING', true, meta);
  }

  async recordConsent(accountId: string, type: ConsentType, granted: boolean, meta: RequestMeta) {
    return this.prisma.consent.create({
      data: {
        accountId,
        type,
        granted,
        policyVersion: await this.settings.get('privacy.policyVersion'),
        ip: meta.ip,
        userAgent: meta.userAgent,
      },
    });
  }
}
