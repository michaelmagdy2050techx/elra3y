import { createHmac, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { jwtVerify, SignJWT } from 'jose';
import type { Env } from '../config/env.js';
import { InjectEnv } from '../config/config.module.js';
import type { AuthKind } from './auth.types.js';

const ISSUER = 'alraei-api';

export interface AccessClaims {
  sub: string;
  sid: string;
  kind: AuthKind;
}

@Injectable()
export class TokenService {
  private readonly accessKey: Uint8Array;

  constructor(@InjectEnv() private readonly env: Env) {
    this.accessKey = new TextEncoder().encode(env.JWT_ACCESS_SECRET);
  }

  /** JWT قصير العمر (افتراضي 15 دقيقة) */
  async signAccess(claims: AccessClaims): Promise<string> {
    return new SignJWT({ sid: claims.sid })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(claims.sub)
      .setIssuer(ISSUER)
      .setAudience(claims.kind)
      .setIssuedAt()
      .setExpirationTime(`${this.env.JWT_ACCESS_TTL_SECONDS}s`)
      .sign(this.accessKey);
  }

  async verifyAccess(token: string, kind: AuthKind): Promise<AccessClaims | null> {
    try {
      const { payload } = await jwtVerify(token, this.accessKey, {
        issuer: ISSUER,
        audience: kind,
        algorithms: ['HS256'],
      });
      if (typeof payload.sub !== 'string' || typeof payload['sid'] !== 'string') return null;
      return { sub: payload.sub, sid: payload['sid'], kind };
    } catch {
      return null;
    }
  }

  /** الـ refresh token عشوائي (مش JWT)، وبنخزن الـ hash بتاعه بس */
  newRefreshToken(): string {
    return randomBytes(32).toString('base64url');
  }

  hashRefreshToken(token: string): string {
    return createHmac('sha256', this.env.JWT_REFRESH_SECRET).update(token).digest('hex');
  }
}
