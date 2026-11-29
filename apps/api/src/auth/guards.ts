import {
  applyDecorators,
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  Injectable,
  SetMetadata,
  UseGuards,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ApiCookieAuth, ApiForbiddenResponse, ApiUnauthorizedResponse } from '@nestjs/swagger';
import type { Request } from 'express';
import { AppError } from '../common/app-error.js';
import type { StaffRole } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AuthenticatedPatient, AuthenticatedStaff } from './auth.types.js';
import { COOKIES } from './cookies.js';
import { SessionService } from './session.service.js';
import { TokenService } from './token.service.js';

const ROLES_KEY = 'staffRoles';

function cookie(req: Request, name: string): string | null {
  const value: unknown = req.cookies?.[name];
  return typeof value === 'string' && value.length > 0 ? value : null;
}

@Injectable()
export class PatientAuthGuard implements CanActivate {
  constructor(
    private readonly tokens: TokenService,
    private readonly sessions: SessionService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<Request>();
    const token = cookie(req, COOKIES.patient.access);
    const claims = token ? await this.tokens.verifyAccess(token, 'patient') : null;
    if (!claims) throw AppError.unauthorized();
    const session = await this.sessions.findActive(claims.sid, 'patient');
    if (!session) throw AppError.unauthorized('SESSION_INVALID', 'الجلسة انتهت. سجل دخول تاني.');
    const account = await this.prisma.patientAccount.findUnique({
      where: { id: claims.sub },
      select: { id: true, anonymizedAt: true },
    });
    if (!account || account.anonymizedAt) throw AppError.unauthorized();
    req.auth = { kind: 'patient', accountId: account.id, sessionId: session.id };
    return true;
  }
}

/** لو المريض داخل بيحط بياناته في الطلب، ولو مش داخل بيكمل عادي (للحجز) */
@Injectable()
export class OptionalPatientAuthGuard implements CanActivate {
  constructor(private readonly inner: PatientAuthGuard) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<Request>();
    if (!cookie(req, COOKIES.patient.access)) return true;
    try {
      await this.inner.canActivate(ctx);
    } catch {
      req.auth = undefined;
    }
    return true;
  }
}

/** المريض لو داخل، أو undefined */
export const OptionalPatient = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): AuthenticatedPatient | undefined => {
    const auth = ctx.switchToHttp().getRequest<Request>().auth;
    return auth?.kind === 'patient' ? auth : undefined;
  },
);

/**
 * بيتأكد إن الموظف داخل وحسابه شغال، وإن دوره من الأدوار المسموحة.
 * بيتحقق من قاعدة البيانات مع كل طلب، فلو الموظف اتوقف أو دوره اتغير بيتطبق فوراً.
 */
@Injectable()
export class StaffAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokenService,
    private readonly sessions: SessionService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<Request>();
    const token = cookie(req, COOKIES.staff.access);
    const claims = token ? await this.tokens.verifyAccess(token, 'staff') : null;
    if (!claims) throw AppError.unauthorized();
    const session = await this.sessions.findActive(claims.sid, 'staff');
    if (!session) throw AppError.unauthorized('SESSION_INVALID', 'الجلسة انتهت. سجل دخول تاني.');
    const staff = await this.prisma.staffUser.findUnique({
      where: { id: claims.sub },
      select: { id: true, role: true, isActive: true, branches: { select: { branchId: true } } },
    });
    if (!staff || !staff.isActive) throw AppError.unauthorized();

    const allowed = this.reflector.getAllAndOverride<StaffRole[] | undefined>(ROLES_KEY, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (allowed && allowed.length > 0 && !allowed.includes(staff.role)) {
      throw AppError.forbidden();
    }

    req.auth = {
      kind: 'staff',
      staffId: staff.id,
      role: staff.role,
      branchIds: staff.branches.map((b) => b.branchId),
      sessionId: session.id,
    };
    return true;
  }
}

/** endpoint للمريض اللي داخل بس */
export const PatientAuth = (): MethodDecorator & ClassDecorator =>
  applyDecorators(
    UseGuards(PatientAuthGuard),
    ApiCookieAuth('patient'),
    ApiUnauthorizedResponse({ description: 'Not signed in as a patient' }),
  );

/**
 * endpoint للموظفين. من غير أدوار = أي موظف داخل.
 * مثال: @Roles('CHEMIST', 'ADMIN')
 */
export const Roles = (...roles: StaffRole[]): MethodDecorator & ClassDecorator =>
  applyDecorators(
    SetMetadata(ROLES_KEY, roles),
    UseGuards(StaffAuthGuard),
    ApiCookieAuth('staff'),
    ApiUnauthorizedResponse({ description: 'Not signed in as staff' }),
    ApiForbiddenResponse({ description: 'Role not allowed' }),
  );

export const CurrentPatient = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): AuthenticatedPatient => {
    const auth = ctx.switchToHttp().getRequest<Request>().auth;
    if (auth?.kind !== 'patient') throw AppError.unauthorized();
    return auth;
  },
);

export const CurrentStaff = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): AuthenticatedStaff => {
    const auth = ctx.switchToHttp().getRequest<Request>().auth;
    if (auth?.kind !== 'staff') throw AppError.unauthorized();
    return auth;
  },
);
