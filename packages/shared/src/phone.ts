import { z } from 'zod';

/**
 * رقم موبايل مصري. بنقبل 01xxxxxxxxx أو +201xxxxxxxxx أو 201xxxxxxxxx
 * وبنحوّله دايماً لصيغة E.164: +201xxxxxxxxx
 */
export const egyptianMobileSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s-]/g, ''))
  .refine((v) => /^(\+?20|0)?1[0125]\d{8}$/.test(v), { message: 'رقم الموبايل مش صحيح' })
  .transform((v) => `+20${v.replace(/^(\+?20|0)/, '')}`);

export type EgyptianMobile = z.output<typeof egyptianMobileSchema>;
