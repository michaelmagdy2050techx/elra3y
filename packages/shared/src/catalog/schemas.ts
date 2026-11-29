import { z } from 'zod';

/**
 * schema للتعديل الجزئي (PATCH): كل الحقول اختيارية ومن غير قيم افتراضية.
 * (الـ partial() في Zod بيسيب القيم الافتراضية، فتعديل حقل واحد كان هيرجّع باقي الحقول لقيمها الافتراضية)
 */
export function patchSchema<T extends z.ZodObject>(schema: T) {
  const shape = Object.fromEntries(
    Object.entries(schema.shape).map(([key, field]) => {
      const inner =
        field instanceof z.ZodDefault ? (field.unwrap() as z.ZodType) : (field as z.ZodType);
      return [key, inner.optional()];
    }),
  );
  return z.object(shape) as unknown as z.ZodType<Partial<z.output<T>>, Partial<z.input<T>>>;
}

const piasters = z.number().int().min(0).max(100_000_000);
const slug = z
  .string()
  .trim()
  .min(2)
  .max(80)
  .regex(/^[\p{L}\p{N}]+(-[\p{L}\p{N}]+)*$/u, {
    message: 'الرابط لازم يكون حروف وأرقام وشرطات بس',
  });
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, { message: 'الوقت لازم يكون HH:mm' });

export const catalogSearchSchema = z.object({
  q: z.string().trim().max(60).optional(),
  category: z.string().trim().max(80).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type CatalogSearch = z.input<typeof catalogSearchSchema>;

export const referenceRangeInputSchema = z
  .object({
    unit: z.string().trim().min(1).max(20),
    sex: z.enum(['MALE', 'FEMALE']).nullable().default(null),
    ageMinDays: z.number().int().min(0).nullable().default(null),
    ageMaxDays: z.number().int().min(0).nullable().default(null),
    low: z.number().nullable().default(null),
    high: z.number().nullable().default(null),
    text: z.string().trim().max(100).nullable().default(null),
  })
  .refine((r) => r.low === null || r.high === null || r.low <= r.high, {
    message: 'الحد الأدنى لازم يكون أقل من الحد الأقصى',
    path: ['low'],
  })
  .refine((r) => r.ageMinDays === null || r.ageMaxDays === null || r.ageMinDays <= r.ageMaxDays, {
    message: 'السن الأدنى لازم يكون أقل من السن الأقصى',
    path: ['ageMinDays'],
  })
  .refine((r) => r.low !== null || r.high !== null || r.text !== null, {
    message: 'لازم تحدد حد أدنى أو أقصى أو قيمة نصية',
  });
export type ReferenceRangeInput = z.input<typeof referenceRangeInputSchema>;

export const referenceRangesSchema = z.object({
  ranges: z.array(referenceRangeInputSchema).max(30),
});

export const labTestInputSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_]{2,20}$/, { message: 'الكود حروف إنجليزي كابيتال وأرقام بس' }),
  slug: slug.optional(),
  nameAr: z.string().trim().min(2).max(120),
  nameEn: z.string().trim().min(2).max(120),
  description: z.string().trim().max(2000).nullable().optional(),
  preparation: z.string().trim().max(1000).nullable().optional(),
  fastingHours: z.number().int().min(0).max(24).default(0),
  turnaroundHours: z
    .number()
    .int()
    .min(1)
    .max(24 * 60),
  price: piasters,
  resultType: z.enum(['NUMERIC', 'TEXT']).default('NUMERIC'),
  defaultUnit: z.string().trim().max(20).nullable().optional(),
  retestIntervalDays: z.number().int().min(1).max(3650).nullable().optional(),
  categoryId: z.string().nullable().optional(),
  isActive: z.boolean().default(true),
});
export type LabTestInput = z.input<typeof labTestInputSchema>;
export const labTestUpdateSchema = patchSchema(labTestInputSchema);
export type LabTestUpdate = z.input<typeof labTestUpdateSchema>;

export const categoryInputSchema = z.object({
  name: z.string().trim().min(2).max(80),
  slug: slug.optional(),
  order: z.number().int().min(0).max(1000).default(0),
});
export const categoryUpdateSchema = patchSchema(categoryInputSchema);

export const packageInputSchema = z.object({
  slug: slug.optional(),
  name: z.string().trim().min(2).max(120),
  tagline: z.string().trim().max(200).nullable().optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  price: piasters,
  isActive: z.boolean().default(true),
  order: z.number().int().min(0).max(1000).default(0),
  testIds: z
    .array(z.string().min(1))
    .min(1, { message: 'الباقة لازم يكون فيها تحليل واحد على الأقل' })
    .max(60),
});
export type PackageInput = z.input<typeof packageInputSchema>;
export const packageUpdateSchema = patchSchema(packageInputSchema);

export const couponInputSchema = z
  .object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9]{3,20}$/, { message: 'الكود حروف إنجليزي وأرقام بس (3 لـ 20)' }),
    type: z.enum(['PERCENT', 'FIXED']),
    value: z.number().int().positive(),
    maxUses: z.number().int().positive().nullable().optional(),
    minSubtotal: piasters.nullable().optional(),
    expiresAt: z.coerce.date().nullable().optional(),
    isActive: z.boolean().default(true),
  })
  .refine((c) => c.type !== 'PERCENT' || c.value <= 100, {
    message: 'النسبة لازم تكون من 1 لـ 100',
    path: ['value'],
  });
export type CouponInput = z.input<typeof couponInputSchema>;
export const couponUpdateSchema = z.object({
  maxUses: z.number().int().positive().nullable().optional(),
  minSubtotal: piasters.nullable().optional(),
  expiresAt: z.coerce.date().nullable().optional(),
  isActive: z.boolean().optional(),
});

const hoursEntry = z
  .object({
    weekday: z.number().int().min(0).max(6),
    opensAt: time,
    closesAt: time,
    capacityPerHour: z.number().int().min(0).max(500),
  })
  .refine((h) => h.opensAt < h.closesAt, {
    message: 'ميعاد الفتح لازم يكون قبل القفل',
    path: ['closesAt'],
  });

/** مواعيد الأسبوع. اليوم اللي مش موجود = إجازة أسبوعية */
export const weeklyHoursSchema = z.object({
  hours: z
    .array(hoursEntry)
    .max(7)
    .refine((h) => new Set(h.map((x) => x.weekday)).size === h.length, {
      message: 'كل يوم يتكتب مرة واحدة بس',
    }),
});
export type WeeklyHours = z.input<typeof weeklyHoursSchema>;

export const branchInputSchema = z.object({
  name: z.string().trim().min(2).max(80),
  slug: slug.optional(),
  address: z.string().trim().min(3).max(300),
  phones: z.array(z.string().trim().min(3).max(20)).max(5).default([]),
  mapUrl: z.url().nullable().optional(),
  isActive: z.boolean().default(true),
});
export type BranchInput = z.input<typeof branchInputSchema>;
export const branchUpdateSchema = patchSchema(branchInputSchema);

export const branchClosureSchema = z.object({
  date: z.iso.date(),
  reason: z.string().trim().max(200).nullable().optional(),
});

export const homeZoneInputSchema = z.object({
  branchId: z.string().min(1),
  name: z.string().trim().min(2).max(80),
  visitFee: piasters,
  isActive: z.boolean().default(true),
});
export type HomeZoneInput = z.input<typeof homeZoneInputSchema>;
export const homeZoneUpdateSchema = patchSchema(homeZoneInputSchema.omit({ branchId: true }));

export const messageTemplateUpdateSchema = z.object({
  body: z.string().trim().min(5).max(1000),
  providerTemplateName: z
    .string()
    .trim()
    .regex(/^[a-z0-9_]{1,512}$/, { message: 'اسم الـ template عند Meta: حروف صغيرة وأرقام و _' })
    .nullable()
    .optional(),
});
