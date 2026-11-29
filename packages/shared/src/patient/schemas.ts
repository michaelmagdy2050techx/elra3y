import { z } from 'zod';

export const PROFILE_RELATIONS = ['SELF', 'SPOUSE', 'CHILD', 'PARENT', 'SIBLING', 'OTHER'] as const;
export const RELATION_LABELS: Record<(typeof PROFILE_RELATIONS)[number], string> = {
  SELF: 'أنا',
  SPOUSE: 'الزوج/الزوجة',
  CHILD: 'ابن/بنت',
  PARENT: 'أب/أم',
  SIBLING: 'أخ/أخت',
  OTHER: 'قريب',
};

export const familyProfileInputSchema = z.object({
  fullName: z.string().trim().min(3, { message: 'اكتب الاسم بالكامل' }).max(100),
  relation: z.enum(['SPOUSE', 'CHILD', 'PARENT', 'SIBLING', 'OTHER']),
  birthDate: z.iso.date().nullable().optional(),
  sex: z.enum(['MALE', 'FEMALE']).nullable().optional(),
});
export type FamilyProfileInput = z.input<typeof familyProfileInputSchema>;

export const profileUpdateSchema = z.object({
  fullName: z.string().trim().min(3).max(100).optional(),
  birthDate: z.iso.date().nullable().optional(),
  sex: z.enum(['MALE', 'FEMALE']).nullable().optional(),
});

export const consentUpdateSchema = z.object({
  type: z.enum(['MARKETING_WHATSAPP', 'TESTIMONIAL_PUBLISH']),
  granted: z.boolean(),
});
export type ConsentUpdate = z.input<typeof consentUpdateSchema>;

export const testimonialInputSchema = z.object({
  rating: z.number().int().min(1).max(5),
  body: z.string().trim().min(10, { message: 'اكتب رأيك في 10 حروف على الأقل' }).max(600),
  displayName: z.string().trim().min(2).max(40),
  /** موافقة صريحة على نشر التقييم على الموقع */
  publishConsent: z.literal(true, { message: 'لازم توافق على نشر رأيك عشان يظهر على الموقع' }),
});

export const deletionRequestSchema = z.object({
  reason: z.string().trim().max(500).optional(),
});
