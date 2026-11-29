import { z } from 'zod';
import { otpCodeSchema } from '../auth/schemas.js';

export const resultValueInputSchema = z
  .object({
    testId: z.string().min(1),
    valueNumeric: z.number().finite().nullable().optional(),
    valueText: z.string().trim().max(500).nullable().optional(),
    /** لو فاضية بتتاخد الوحدة الافتراضية للتحليل */
    unit: z.string().trim().max(20).nullable().optional(),
  })
  .refine((v) => (v.valueNumeric ?? null) !== null || !!v.valueText, {
    message: 'اكتب قيمة رقمية أو نصية',
    path: ['valueNumeric'],
  });

export const resultValuesSchema = z.object({
  values: z.array(resultValueInputSchema).min(1).max(100),
});
export type ResultValuesInput = z.input<typeof resultValuesSchema>;

export const trackRequestSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^RS-\d{2}-\d{6}$/, { message: 'كود الحجز شكله كده: RS-26-000123' }),
});

export const trackVerifySchema = trackRequestSchema.extend({ otp: otpCodeSchema });

export const resultLinkVerifySchema = z.object({ code: otpCodeSchema });

/** "+201012345678" → "+2010•••••678" */
export function maskPhone(phone: string): string {
  if (phone.length < 8) return '•••';
  return `${phone.slice(0, 5)}${'•'.repeat(phone.length - 8)}${phone.slice(-3)}`;
}
