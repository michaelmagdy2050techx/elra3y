import { Injectable, Logger } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { AppError } from '../common/app-error.js';
import type { RequestMeta } from '../common/request-meta.js';
import type { Env } from '../config/env.js';
import { InjectEnv } from '../config/config.module.js';
import type { AuthSession, SubjectType } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AuthKind } from './auth.types.js';
import { TokenService } from './token.service.js';

export interface IssuedTokens {
  session: AuthSession;
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: Date;
}

const subjectType = (kind: AuthKind): SubjectType => (kind === 'patient' ? 'PATIENT' : 'STAFF');

@Injectable()
export class SessionService {
  private readonly logger = new Logger('Sessions');

  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokenService,
    private readonly audit: AuditService,
    @InjectEnv() private readonly env: Env,
  ) {}

  private ttlSeconds(kind: AuthKind): number {
    return kind === 'patient'
      ? this.env.JWT_REFRESH_TTL_SECONDS
      : this.env.STAFF_REFRESH_TTL_SECONDS;
  }

  async create(kind: AuthKind, subjectId: string, meta: RequestMeta): Promise<IssuedTokens> {
    const refreshToken = this.tokens.newRefreshToken();
    const refreshExpiresAt = new Date(Date.now() + this.ttlSeconds(kind) * 1000);
    const session = await this.prisma.authSession.create({
      data: {
        subjectType: subjectType(kind),
        subjectId,
        refreshTokenHash: this.tokens.hashRefreshToken(refreshToken),
        expiresAt: refreshExpiresAt,
        ip: meta.ip,
        userAgent: meta.userAgent,
      },
    });
    const accessToken = await this.tokens.signAccess({ sub: subjectId, sid: session.id, kind });
    return { session, accessToken, refreshToken, refreshExpiresAt };
  }

  /**
   * تجديد الجلسة: الـ refresh token القديم بيتلغي ويتعمل واحد جديد.
   * لو حد استخدم token اتلغى قبل كده (يعني اتسرق)، كل جلسات الشخص ده بتتقفل.
   */
  async rotate(kind: AuthKind, refreshToken: string, meta: RequestMeta): Promise<IssuedTokens> {
    const existing = await this.prisma.authSession.findUnique({
      where: { refreshTokenHash: this.tokens.hashRefreshToken(refreshToken) },
    });
    if (!existing || existing.subjectType !== subjectType(kind)) {
      throw AppError.unauthorized('SESSION_INVALID', 'الجلسة انتهت. سجل دخول تاني.');
    }
    if (existing.revokedAt) {
      await this.revokeAll(kind, existing.subjectId);
      this.logger.warn(`Refresh token reuse detected for ${kind} ${existing.subjectId}`);
      await this.audit.record({
        actorType: subjectType(kind),
        actorId: existing.subjectId,
        action: 'auth.refresh_reuse',
        entityType: 'AuthSession',
        entityId: existing.id,
        meta,
      });
      throw AppError.unauthorized('SESSION_INVALID', 'الجلسة انتهت. سجل دخول تاني.');
    }
    if (existing.expiresAt <= new Date()) {
      throw AppError.unauthorized('SESSION_EXPIRED', 'الجلسة انتهت. سجل دخول تاني.');
    }

    const next = await this.create(kind, existing.subjectId, meta);
    // update مشروط: لو طلبين جم في نفس اللحظة بنفس التوكن، واحد بس ينجح
    const revoked = await this.prisma.authSession.updateMany({
      where: { id: existing.id, revokedAt: null },
      data: { revokedAt: new Date(), replacedById: next.session.id },
    });
    if (revoked.count === 0) {
      await this.revoke(next.session.id);
      throw AppError.unauthorized('SESSION_INVALID', 'الجلسة انتهت. سجل دخول تاني.');
    }
    return next;
  }

  async findActive(sessionId: string, kind: AuthKind): Promise<AuthSession | null> {
    const session = await this.prisma.authSession.findUnique({ where: { id: sessionId } });
    if (
      !session ||
      session.subjectType !== subjectType(kind) ||
      session.revokedAt ||
      session.expiresAt <= new Date()
    ) {
      return null;
    }
    return session;
  }

  async revoke(sessionId: string): Promise<void> {
    await this.prisma.authSession.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async revokeByRefreshToken(refreshToken: string): Promise<void> {
    await this.prisma.authSession.updateMany({
      where: { refreshTokenHash: this.tokens.hashRefreshToken(refreshToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async revokeAll(kind: AuthKind, subjectId: string): Promise<void> {
    await this.prisma.authSession.updateMany({
      where: { subjectType: subjectType(kind), subjectId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}
