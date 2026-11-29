import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import { ApiAcceptedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import {
  patientOtpRequestSchema,
  patientOtpVerifySchema,
  staffLoginSchema,
  staffOtpVerifySchema,
  type PatientOtpVerify,
  type StaffLogin,
  type StaffOtpVerify,
} from '@alraei/shared';
import type { Request, Response } from 'express';
import { AppError } from '../common/app-error.js';
import { Meta, type RequestMeta } from '../common/request-meta.js';
import { RateLimitService } from '../common/rate-limit.service.js';
import { ZodPipe } from '../common/zod.pipe.js';
import type { Env } from '../config/env.js';
import { InjectEnv } from '../config/config.module.js';
import type { AuthenticatedPatient, AuthenticatedStaff, AuthKind } from './auth.types.js';
import { clearAuthCookies, COOKIES, setAuthCookies } from './cookies.js';
import { CurrentPatient, CurrentStaff, PatientAuth, Roles } from './guards.js';
import { PatientAuthService } from './patient-auth.service.js';
import { SessionService } from './session.service.js';
import { StaffAuthService } from './staff-auth.service.js';

/** تجديد الجلسة والخروج: نفس المنطق للمريض والموظف */
abstract class SessionEndpoints {
  protected abstract readonly kind: AuthKind;

  constructor(
    protected readonly sessions: SessionService,
    protected readonly env: Env,
  ) {}

  protected async doRefresh(req: Request, res: Response, meta: RequestMeta) {
    const token: unknown = req.cookies?.[COOKIES[this.kind].refresh];
    if (typeof token !== 'string' || !token) {
      throw AppError.unauthorized('SESSION_INVALID', 'الجلسة انتهت. سجل دخول تاني.');
    }
    try {
      const tokens = await this.sessions.rotate(this.kind, token, meta);
      setAuthCookies(res, this.env, this.kind, tokens);
      return { ok: true };
    } catch (err) {
      clearAuthCookies(res, this.env, this.kind);
      throw err;
    }
  }

  protected async doLogout(req: Request, res: Response) {
    const token: unknown = req.cookies?.[COOKIES[this.kind].refresh];
    if (typeof token === 'string' && token) await this.sessions.revokeByRefreshToken(token);
    clearAuthCookies(res, this.env, this.kind);
    return { ok: true };
  }
}

@ApiTags('auth')
@Controller('auth/patient')
export class PatientAuthController extends SessionEndpoints {
  protected readonly kind = 'patient' as const;

  constructor(
    private readonly auth: PatientAuthService,
    private readonly rateLimit: RateLimitService,
    sessions: SessionService,
    @InjectEnv() env: Env,
  ) {
    super(sessions, env);
  }

  @Post('otp')
  @HttpCode(202)
  @ApiAcceptedResponse({ description: 'OTP sent on WhatsApp (SMS fallback)' })
  requestOtp(
    @Body(new ZodPipe(patientOtpRequestSchema)) body: { phone: string },
    @Meta() meta: RequestMeta,
  ) {
    return this.auth.requestOtp(body.phone, meta);
  }

  @Post('verify')
  @HttpCode(200)
  async verify(
    @Body(new ZodPipe(patientOtpVerifySchema)) body: PatientOtpVerify,
    @Meta() meta: RequestMeta,
    @Res({ passthrough: true }) res: Response,
  ) {
    if (meta.ip) await this.rateLimit.consume(`otp:verify-ip:${meta.ip}`, 30, 15 * 60);
    const { tokens, isNewAccount } = await this.auth.verifyOtp(body.phone, body.code, meta);
    setAuthCookies(res, this.env, 'patient', tokens);
    return { isNewAccount };
  }

  @Post('refresh')
  @HttpCode(200)
  refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Meta() meta: RequestMeta,
  ) {
    return this.doRefresh(req, res, meta);
  }

  @Post('logout')
  @HttpCode(200)
  logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.doLogout(req, res);
  }

  @Get('me')
  @PatientAuth()
  @ApiOkResponse({ description: 'Current patient account with family profiles' })
  me(@CurrentPatient() patient: AuthenticatedPatient) {
    return this.auth.me(patient.accountId);
  }
}

@ApiTags('auth')
@Controller('auth/staff')
export class StaffAuthController extends SessionEndpoints {
  protected readonly kind = 'staff' as const;

  constructor(
    private readonly auth: StaffAuthService,
    sessions: SessionService,
    @InjectEnv() env: Env,
  ) {
    super(sessions, env);
  }

  @Post('login')
  @HttpCode(200)
  @ApiOkResponse({ description: 'Password OK: second-factor code sent, returns challengeId' })
  login(@Body(new ZodPipe(staffLoginSchema)) body: StaffLogin, @Meta() meta: RequestMeta) {
    return this.auth.login(body.email, body.password, meta);
  }

  @Post('verify')
  @HttpCode(200)
  async verify(
    @Body(new ZodPipe(staffOtpVerifySchema)) body: StaffOtpVerify,
    @Meta() meta: RequestMeta,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { tokens } = await this.auth.verify(body.challengeId, body.code, meta);
    setAuthCookies(res, this.env, 'staff', tokens);
    return { ok: true };
  }

  @Post('refresh')
  @HttpCode(200)
  refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Meta() meta: RequestMeta,
  ) {
    return this.doRefresh(req, res, meta);
  }

  @Post('logout')
  @HttpCode(200)
  logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.doLogout(req, res);
  }

  @Get('me')
  @Roles()
  me(@CurrentStaff() staff: AuthenticatedStaff) {
    return this.auth.me(staff.staffId);
  }
}
