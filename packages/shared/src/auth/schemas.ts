import { z } from 'zod';
import { egyptianMobileSchema } from '../phone.js';

export const otpCodeSchema = z
  .string()
  .trim()
  .regex(/^\d{6}$/, { message: 'الكود لازم يكون 6 أرقام' });

/** طلب كود دخول للمريض */
export const patientOtpRequestSchema = z.object({
  phone: egyptianMobileSchema,
});
export type PatientOtpRequest = z.input<typeof patientOtpRequestSchema>;

/** تأكيد كود دخول المريض. الموافقة على سياسة الخصوصية إلزامية. */
export const patientOtpVerifySchema = z.object({
  phone: egyptianMobileSchema,
  code: otpCodeSchema,
  acceptPrivacyPolicy: z.literal(true, {
    message: 'لازم توافق على سياسة الخصوصية عشان تكمل',
  }),
});
export type PatientOtpVerify = z.input<typeof patientOtpVerifySchema>;

export const staffLoginSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email({ message: 'الإيميل مش صحيح' })),
  password: z.string().min(1).max(200),
});
export type StaffLogin = z.input<typeof staffLoginSchema>;

export const staffOtpVerifySchema = z.object({
  challengeId: z.string().min(1).max(64),
  code: otpCodeSchema,
});
export type StaffOtpVerify = z.input<typeof staffOtpVerifySchema>;

/** شكل الخطأ الموحد من الـ API */
export interface ApiError {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}
