import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { AppError } from '../common/app-error.js';
import { RateLimitService } from '../common/rate-limit.service.js';
import type { Env } from '../config/env.js';
import { InjectEnv } from '../config/config.module.js';
import type {
  MessageChannel,
  OtpChallenge,
  OtpPurpose,
  Prisma,
} from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

export interface IssueOtpInput {
  /** رقم الموبايل أو id الموظف */
  target: string;
  purpose: OtpPurpose;
  channel: MessageChannel;
  ip: string | null;
  context?: Prisma.InputJsonValue;
}

export interface IssuedOtp {
  challenge: OtpChallenge;
  /** الكود نفسه: بيتبعت للمستخدم وعمره ما بيتخزن */
  code: string;
}

const WINDOW_SECONDS = 15 * 60;
const IP_SEND_LIMIT = 10;

@Injectable()
export class OtpService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rateLimit: RateLimitService,
    @InjectEnv() private readonly env: Env,
  ) {}

  get ttlSeconds(): number {
    return this.env.OTP_TTL_SECONDS;
  }

  async issue(input: IssueOtpInput): Promise<IssuedOtp> {
    await this.rateLimit.consume(
      `otp:send:${input.purpose}:${input.target}`,
      this.env.OTP_SEND_LIMIT,
      WINDOW_SECONDS,
    );
    if (input.ip)
      await this.rateLimit.consume(`otp:send-ip:${input.ip}`, IP_SEND_LIMIT, WINDOW_SECONDS);

    const code =
      this.env.OTP_MODE === 'fixed'
        ? this.env.OTP_FIXED_CODE
        : String(randomInt(0, 1_000_000)).padStart(6, '0');

    // أي كود قديم لنفس الغرض بيتلغي، عشان يفضل كود واحد صالح بس
    await this.prisma.otpChallenge.updateMany({
      where: { target: input.target, purpose: input.purpose, consumedAt: null },
      data: { expiresAt: new Date() },
    });

    const challenge = await this.prisma.otpChallenge.create({
      data: {
        target: input.target,
        purpose: input.purpose,
        channel: input.channel,
        codeHash: this.hash(input.target, input.purpose, code),
        expiresAt: new Date(Date.now() + this.env.OTP_TTL_SECONDS * 1000),
        ip: input.ip,
        context: input.context,
      },
    });
    return { challenge, code };
  }

  /** بيتأكد من آخر كود صالح لنفس الرقم والغرض */
  async verifyLatest(target: string, purpose: OtpPurpose, code: string): Promise<OtpChallenge> {
    const challenge = await this.prisma.otpChallenge.findFirst({
      where: { target, purpose, consumedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
    });
    return this.check(challenge, code);
  }

  /** بيتأكد من كود معين بالـ id بتاعه (دخول الموظفين) */
  async verifyChallenge(
    challengeId: string,
    purpose: OtpPurpose,
    code: string,
  ): Promise<OtpChallenge> {
    const challenge = await this.prisma.otpChallenge.findFirst({
      where: { id: challengeId, purpose, consumedAt: null, expiresAt: { gt: new Date() } },
    });
    return this.check(challenge, code);
  }

  private async check(challenge: OtpChallenge | null, code: string): Promise<OtpChallenge> {
    if (!challenge) {
      throw AppError.badRequest('OTP_INVALID', 'الكود غلط أو انتهت صلاحيته. اطلب كود جديد.');
    }
    if (challenge.attempts >= this.env.OTP_MAX_ATTEMPTS) {
      throw AppError.badRequest('OTP_LOCKED', 'محاولات كتير غلط. اطلب كود جديد.');
    }
    const expected = Buffer.from(challenge.codeHash, 'hex');
    const actual = Buffer.from(this.hash(challenge.target, challenge.purpose, code), 'hex');
    if (!timingSafeEqual(expected, actual)) {
      const updated = await this.prisma.otpChallenge.update({
        where: { id: challenge.id },
        data: { attempts: { increment: 1 } },
      });
      const remaining = Math.max(this.env.OTP_MAX_ATTEMPTS - updated.attempts, 0);
      throw AppError.badRequest(
        remaining === 0 ? 'OTP_LOCKED' : 'OTP_INVALID',
        remaining === 0 ? 'محاولات كتير غلط. اطلب كود جديد.' : 'الكود غلط.',
        { remainingAttempts: remaining },
      );
    }
    // update مشروط: الكود يتستخدم مرة واحدة بس حتى لو جه طلبين في نفس اللحظة
    const consumed = await this.prisma.otpChallenge.updateMany({
      where: { id: challenge.id, consumedAt: null },
      data: { consumedAt: new Date() },
    });
    if (consumed.count === 0) {
      throw AppError.badRequest('OTP_INVALID', 'الكود غلط أو انتهت صلاحيته. اطلب كود جديد.');
    }
    return challenge;
  }

  private hash(target: string, purpose: OtpPurpose, code: string): string {
    return createHmac('sha256', this.env.OTP_SECRET)
      .update(`${purpose}:${target}:${code}`)
      .digest('hex');
  }
}
