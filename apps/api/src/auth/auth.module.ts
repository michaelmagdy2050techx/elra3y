import { Global, Module } from '@nestjs/common';
import { CodeSequenceService } from '../common/code-sequence.service.js';
import { CsrfController } from '../common/csrf.js';
import { RateLimitService } from '../common/rate-limit.service.js';
import { PatientAuthController, StaffAuthController } from './auth.controller.js';
import { OptionalPatientAuthGuard, PatientAuthGuard, StaffAuthGuard } from './guards.js';
import { OtpService } from './otp.service.js';
import { PatientAccountsService } from './patient-accounts.service.js';
import { PatientAuthService } from './patient-auth.service.js';
import { SessionService } from './session.service.js';
import { StaffAuthService } from './staff-auth.service.js';
import { StaffOtpDelivery } from './staff-otp.delivery.js';
import { TokenService } from './token.service.js';

@Global()
@Module({
  controllers: [CsrfController, PatientAuthController, StaffAuthController],
  providers: [
    CodeSequenceService,
    RateLimitService,
    TokenService,
    SessionService,
    OtpService,
    StaffOtpDelivery,
    PatientAccountsService,
    PatientAuthService,
    StaffAuthService,
    PatientAuthGuard,
    OptionalPatientAuthGuard,
    StaffAuthGuard,
  ],
  exports: [
    CodeSequenceService,
    RateLimitService,
    TokenService,
    SessionService,
    OtpService,
    PatientAccountsService,
    PatientAuthGuard,
    OptionalPatientAuthGuard,
    StaffAuthGuard,
  ],
})
export class AuthModule {}
