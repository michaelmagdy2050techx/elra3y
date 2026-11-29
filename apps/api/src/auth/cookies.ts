import type { CookieOptions, Response } from 'express';
import type { Env } from '../config/env.js';
import type { AuthKind } from './auth.types.js';

/** كوكيز منفصلة للمريض والموظف، عشان الجلستين ميتلخبطوش لو اتفتحوا في نفس المتصفح */
export const COOKIES = {
  patient: { access: 'rs_pt_at', refresh: 'rs_pt_rt' },
  staff: { access: 'rs_st_at', refresh: 'rs_st_rt' },
} as const;

function base(env: Env): CookieOptions {
  return { httpOnly: true, secure: env.COOKIE_SECURE, sameSite: 'lax', domain: env.COOKIE_DOMAIN };
}

/** الـ refresh token بيتبعت بس لـ endpoints الدخول بتاعة نفس النوع */
const refreshPath = (kind: AuthKind): string => `/api/auth/${kind}`;

export function setAuthCookies(
  res: Response,
  env: Env,
  kind: AuthKind,
  tokens: { accessToken: string; refreshToken: string; refreshExpiresAt: Date },
): void {
  res.cookie(COOKIES[kind].access, tokens.accessToken, {
    ...base(env),
    path: '/',
    maxAge: env.JWT_ACCESS_TTL_SECONDS * 1000,
  });
  res.cookie(COOKIES[kind].refresh, tokens.refreshToken, {
    ...base(env),
    path: refreshPath(kind),
    expires: tokens.refreshExpiresAt,
  });
}

export function clearAuthCookies(res: Response, env: Env, kind: AuthKind): void {
  res.clearCookie(COOKIES[kind].access, { ...base(env), path: '/' });
  res.clearCookie(COOKIES[kind].refresh, { ...base(env), path: refreshPath(kind) });
}
