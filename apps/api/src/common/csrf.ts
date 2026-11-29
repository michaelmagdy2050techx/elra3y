import { randomBytes, timingSafeEqual } from 'node:crypto';
import {
  CanActivate,
  Controller,
  ExecutionContext,
  Get,
  Injectable,
  Res,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import type { Env } from '../config/env.js';
import { InjectEnv } from '../config/config.module.js';
import { AppError } from './app-error.js';

export const CSRF_COOKIE = 'rs_csrf';
export const CSRF_HEADER = 'x-csrf-token';
const SKIP_CSRF = 'skipCsrf';

/** للـ webhooks اللي بتيجي من سيرفرات خارجية (ومتأمنة بتوقيع خاص بيها) */
export const SkipCsrf = (): MethodDecorator & ClassDecorator => SetMetadata(SKIP_CSRF, true);

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * حماية CSRF بطريقة double-submit: الـ API بيحط token في كوكي httpOnly وبيرجعه في الـ body،
 * والواجهة لازم تبعته في الهيدر x-csrf-token مع أي طلب بيغير حاجة.
 */
@Injectable()
export class CsrfGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx.switchToHttp().getRequest<Request>();
    if (SAFE_METHODS.has(req.method)) return true;
    const skip = this.reflector.getAllAndOverride<boolean>(SKIP_CSRF, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (skip) return true;

    const cookie: unknown = req.cookies?.[CSRF_COOKIE];
    const header = req.headers[CSRF_HEADER];
    if (typeof cookie !== 'string' || typeof header !== 'string' || !safeEqual(cookie, header)) {
      throw AppError.forbidden('CSRF_INVALID', 'الجلسة انتهت. حدّث الصفحة وجرب تاني.');
    }
    return true;
  }
}

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

@ApiTags('auth')
@Controller('auth/csrf')
export class CsrfController {
  constructor(@InjectEnv() private readonly env: Env) {}

  @Get()
  @ApiOkResponse({ description: 'CSRF token to send back in the x-csrf-token header' })
  issue(@Res({ passthrough: true }) res: Response): { csrfToken: string } {
    const token = randomBytes(32).toString('base64url');
    res.cookie(CSRF_COOKIE, token, {
      httpOnly: true,
      secure: this.env.COOKIE_SECURE,
      sameSite: 'lax',
      domain: this.env.COOKIE_DOMAIN,
      path: '/',
    });
    return { csrfToken: token };
  }
}
