import { z } from 'zod';

const bool = z
  .enum(['true', 'false'])
  .default('false')
  .transform((v) => v === 'true');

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
    OTP_MODE: z.enum(['fixed', 'random']).default('fixed'),
    OTP_FIXED_CODE: z
      .string()
      .regex(/^\d{6}$/)
      .default('123456'),
    S3_FORCE_PATH_STYLE: bool,
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production' && env.OTP_MODE === 'fixed') {
      ctx.addIssue({
        code: 'custom',
        path: ['OTP_MODE'],
        message: 'OTP_MODE=fixed is not allowed in production',
      });
    }
  });

export type Env = z.output<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Invalid environment variables:\n${issues.join('\n')}`);
  }
  return parsed.data;
}
