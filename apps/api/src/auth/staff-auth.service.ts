import { Injectable } from '@nestjs/common';
import { hash, verify } from 'argon2';
import { AuditService } from '../audit/audit.service.js';
import { AppError } from '../common/app-error.js';
import { RateLimitService } from '../common/rate-limit.service.js';
import type { RequestMeta } from '../common/request-meta.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { OtpService } from './otp.service.js';
import { SessionService, type IssuedTokens } from './session.service.js';
import { StaffOtpDelivery } from './staff-otp.delivery.js';

const WINDOW = 15 * 60;
const INVALID = (): AppError =>
  AppError.unauthorized('INVALID_CREDENTIALS', 'الإيميل أو الباسورد غلط.');

@Injectable()
export class StaffAuthService {
  /** hash وهمي عشان وقت الرد يبقى واحد سواء الإيميل موجود ولا لأ */
  private dummyHash: Promise<string> | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly otp: OtpService,
    private readonly sessions: SessionService,
    private readonly delivery: StaffOtpDelivery,
    private readonly rateLimit: RateLimitService,
    private readonly audit: AuditService,
  ) {}

  /** الخطوة الأولى: إيميل وباسورد. لو صح، بيتبعت كود للخطوة التانية. */
  async login(
    email: string,
    password: string,
    meta: RequestMeta,
  ): Promise<{ challengeId: string; expiresInSeconds: number }> {
    if (meta.ip) await this.rateLimit.consume(`staff-login-ip:${meta.ip}`, 20, WINDOW);
    await this.rateLimit.consume(`staff-login:${email}`, 10, WINDOW);

    const staff = await this.prisma.staffUser.findUnique({ where: { email } });
    this.dummyHash ??= hash('not-a-real-password');
    const ok = await verify(staff?.passwordHash ?? (await this.dummyHash), password);

    if (!staff || !ok || !staff.isActive) {
      await this.audit.record({
        actorType: 'ANONYMOUS',
        actorId: staff?.id ?? null,
        action: 'auth.staff.login_failed',
        entityType: 'StaffUser',
        entityId: staff?.id ?? null,
        meta,
        metadata: { email, reason: !staff || !ok ? 'bad_credentials' : 'inactive' },
      });
      throw INVALID();
    }

    const { challenge, code } = await this.otp.issue({
      target: staff.id,
      purpose: 'STAFF_2FA',
      channel: 'WHATSAPP',
      ip: meta.ip,
    });
    await this.delivery.deliver(staff, code, Math.round(this.otp.ttlSeconds / 60));
    return { challengeId: challenge.id, expiresInSeconds: this.otp.ttlSeconds };
  }

  /** الخطوة التانية: الكود */
  async verify(
    challengeId: string,
    code: string,
    meta: RequestMeta,
  ): Promise<{ tokens: IssuedTokens; staffId: string }> {
    if (meta.ip) await this.rateLimit.consume(`staff-verify-ip:${meta.ip}`, 30, WINDOW);
    const challenge = await this.otp.verifyChallenge(challengeId, 'STAFF_2FA', code);
    const staff = await this.prisma.staffUser.findUnique({ where: { id: challenge.target } });
    if (!staff || !staff.isActive) throw INVALID();

    await this.prisma.staffUser.update({
      where: { id: staff.id },
      data: { lastLoginAt: new Date() },
    });
    const tokens = await this.sessions.create('staff', staff.id, meta);
    await this.audit.record({
      actorType: 'STAFF',
      actorId: staff.id,
      action: 'auth.staff.login',
      entityType: 'StaffUser',
      entityId: staff.id,
      meta,
    });
    return { tokens, staffId: staff.id };
  }

  async me(staffId: string) {
    return this.prisma.staffUser.findUniqueOrThrow({
      where: { id: staffId },
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        branches: { select: { branch: { select: { id: true, name: true } } } },
      },
    });
  }
}
