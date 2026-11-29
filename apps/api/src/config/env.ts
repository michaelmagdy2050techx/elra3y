import { z } from 'zod';

const bool = z.enum(['true', 'false']).transform((v) => v === 'true');
const secret = z.string().min(32, { message: 'must be at least 32 characters' });

/**
 * كل متغيرات البيئة بتتأكد هنا مرة واحدة وقت التشغيل.
 * لو فيه متغير ناقص أو غلط، الـ API ميشتغلش أصلاً.
 */
export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    API_PORT: z.coerce.number().int().positive().default(4000),
    CORS_ORIGINS: z
      .string()
      .default('http://localhost:3000,http://localhost:5173')
      .transform((v) =>
        v
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      ),
    PUBLIC_WEB_URL: z.url().default('http://localhost:3000'),
    /** عدد الـ proxies اللي قدام الـ API (مثلاً Caddy = 1) عشان نقرا IP المستخدم الحقيقي */
    TRUST_PROXY: z.coerce.number().int().min(0).default(0),

    DATABASE_URL: z.string().min(1),
    REDIS_URL: z.string().min(1).default('redis://localhost:6379'),

    JWT_ACCESS_SECRET: secret,
    JWT_REFRESH_SECRET: secret,
    JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().positive().default(900),
    /** مدة جلسة المريض (افتراضي 30 يوم) */
    JWT_REFRESH_TTL_SECONDS: z.coerce
      .number()
      .int()
      .positive()
      .default(30 * 24 * 3600),
    /** مدة جلسة الموظف (افتراضي 12 ساعة) */
    STAFF_REFRESH_TTL_SECONDS: z.coerce
      .number()
      .int()
      .positive()
      .default(12 * 3600),
    COOKIE_DOMAIN: z.string().optional(),
    /** افتراضياً true في production */
    COOKIE_SECURE: bool.optional(),

    OTP_SECRET: secret,
    OTP_MODE: z.enum(['fixed', 'random']).default('fixed'),
    OTP_FIXED_CODE: z
      .string()
      .regex(/^\d{6}$/)
      .default('123456'),
    OTP_TTL_SECONDS: z.coerce.number().int().positive().default(300),
    OTP_MAX_ATTEMPTS: z.coerce.number().int().positive().default(5),
    /** أقصى عدد أكواد لنفس الرقم في ربع ساعة */
    OTP_SEND_LIMIT: z.coerce.number().int().positive().default(3),

    WHATSAPP_DRIVER: z.enum(['log', 'meta']).default('log'),
    WHATSAPP_PHONE_NUMBER_ID: z.string().optional(),
    WHATSAPP_ACCESS_TOKEN: z.string().optional(),
    WHATSAPP_WEBHOOK_VERIFY_TOKEN: z.string().optional(),
    WHATSAPP_APP_SECRET: z.string().optional(),
    WHATSAPP_API_VERSION: z
      .string()
      .regex(/^v\d+\.\d+$/)
      .default('v23.0'),
    WHATSAPP_TEMPLATE_LANGUAGE: z.string().default('ar'),
    SMS_DRIVER: z.enum(['log']).default('log'),
    /** طريقة إرسال كود الدخول التاني للموظفين */
    STAFF_OTP_DRIVER: z.enum(['log', 'whatsapp']).default('log'),

    /** تشغيل الـ workers (إرسال الرسايل) جوه نفس الـ process */
    RUN_WORKERS: bool.default(true),
    MESSAGE_MAX_ATTEMPTS: z.coerce.number().int().positive().default(5),
    /** أول انتظار قبل إعادة المحاولة، وبيتضاعف كل مرة */
    MESSAGE_RETRY_BACKOFF_MS: z.coerce.number().int().positive().default(30_000),

    S3_ENDPOINT: z.url().optional(),
    S3_REGION: z.string().default('us-east-1'),
    S3_BUCKET: z.string().min(3),
    S3_ACCESS_KEY_ID: z.string().min(1),
    S3_SECRET_ACCESS_KEY: z.string().min(1),
    S3_FORCE_PATH_STYLE: bool.default(false),
    /** مفتاح AES-256 لتشفير ملفات النتايج: 32 بايت بصيغة base64 */
    FILE_ENCRYPTION_KEY: z.string().refine((v) => Buffer.from(v, 'base64').length === 32, {
      message: 'must be 32 bytes encoded as base64 (openssl rand -base64 32)',
    }),

    PAYMENT_DRIVER: z.enum(['pay_on_visit']).default('pay_on_visit'),
  })
  .superRefine((env, ctx) => {
    if (env.WHATSAPP_DRIVER === 'meta') {
      for (const key of [
        'WHATSAPP_PHONE_NUMBER_ID',
        'WHATSAPP_ACCESS_TOKEN',
        'WHATSAPP_WEBHOOK_VERIFY_TOKEN',
        'WHATSAPP_APP_SECRET',
      ] as const) {
        if (!env[key]) {
          ctx.addIssue({
            code: 'custom',
            path: [key],
            message: 'required when WHATSAPP_DRIVER=meta',
          });
        }
      }
    }
    if (env.NODE_ENV === 'production' && env.OTP_MODE === 'fixed') {
      ctx.addIssue({
        code: 'custom',
        path: ['OTP_MODE'],
        message: 'OTP_MODE=fixed is not allowed in production',
      });
    }
    if (env.NODE_ENV === 'production' && env.STAFF_OTP_DRIVER === 'log') {
      ctx.addIssue({
        code: 'custom',
        path: ['STAFF_OTP_DRIVER'],
        message: 'STAFF_OTP_DRIVER=log is not allowed in production',
      });
    }
  })
  .transform((env) => ({
    ...env,
    COOKIE_SECURE: env.COOKIE_SECURE ?? env.NODE_ENV === 'production',
  }));

export type Env = z.output<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Invalid environment variables:\n${issues.join('\n')}`);
  }
  return parsed.data;
}
