import { z } from 'zod';
import { otpCodeSchema } from '../auth/schemas.js';
import { egyptianMobileSchema } from '../phone.js';

export const bookingItemSchema = z.object({
  type: z.enum(['test', 'package']),
  id: z.string().min(1).max(64),
});
export type BookingItemInput = z.input<typeof bookingItemSchema>;

const items = z.array(bookingItemSchema).min(1, { message: 'اختار تحليل واحد على الأقل' }).max(40);

export const bookingLocationSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('BRANCH'), branchId: z.string().min(1) }),
  z.object({
    type: z.literal('HOME'),
    zoneId: z.string().min(1),
    address: z.string().trim().min(5, { message: 'اكتب العنوان بالتفصيل' }).max(300),
    addressNotes: z.string().trim().max(300).optional(),
  }),
]);
export type BookingLocationInput = z.input<typeof bookingLocationSchema>;

const couponCode = z.string().trim().toUpperCase().max(20).optional();

/** حساب السعر من غير حجز (للملخص اللي على الجنب وتجربة كود الخصم) */
export const bookingQuoteSchema = z.object({
  items,
  location: bookingLocationSchema.optional(),
  couponCode,
});
export type BookingQuoteInput = z.input<typeof bookingQuoteSchema>;

export const availabilityQuerySchema = z.object({
  locationType: z.enum(['BRANCH', 'HOME']),
  locationId: z.string().min(1),
  from: z.iso.date().optional(),
  days: z.coerce.number().int().min(1).max(14).default(7),
});
export type AvailabilityQuery = z.input<typeof availabilityQuerySchema>;

export const bookingPatientSchema = z
  .object({
    fullName: z.string().trim().min(3, { message: 'اكتب الاسم بالكامل' }).max(100),
    phone: egyptianMobileSchema,
    /** الحجز لصاحب الرقم نفسه ولا لحد من عيلته */
    forSelf: z.boolean(),
    /** فرد عيلة متسجل قبل كده (للي داخل بحسابه) */
    profileId: z.string().min(1).optional(),
    relation: z.enum(['SPOUSE', 'CHILD', 'PARENT', 'SIBLING', 'OTHER']).optional(),
    birthDate: z.iso.date().optional(),
    sex: z.enum(['MALE', 'FEMALE']).optional(),
  })
  .refine((p) => p.forSelf || p.profileId || p.relation, {
    message: 'حدد صلة القرابة',
    path: ['relation'],
  });

export const bookingCreateSchema = z.object({
  items,
  location: bookingLocationSchema,
  slotStart: z.iso.datetime(),
  patient: bookingPatientSchema,
  couponCode,
  /** كود التحقق من الموبايل (مش مطلوب لو المريض داخل بحسابه) */
  otpCode: otpCodeSchema.optional(),
  acceptPrivacyPolicy: z.literal(true, { message: 'لازم توافق على سياسة الخصوصية عشان تكمل' }),
  notes: z.string().trim().max(500).optional(),
});
export type BookingCreateInput = z.input<typeof bookingCreateSchema>;

export const bookingOtpRequestSchema = z.object({ phone: egyptianMobileSchema });

export const bookingCancelSchema = z.object({
  reason: z.string().trim().max(300).optional(),
});

export const bookingRescheduleSchema = z.object({ slotStart: z.iso.datetime() });

export const BOOKING_STATUSES = [
  'NEW',
  'CONFIRMED',
  'SAMPLE_COLLECTED',
  'IN_LAB',
  'RESULT_READY',
  'DELIVERED',
  'CANCELLED',
] as const;
export type BookingStatusValue = (typeof BOOKING_STATUSES)[number];

/** الحالات اللي الحجز يقدر يتنقل لها من كل حالة */
export const BOOKING_TRANSITIONS: Record<BookingStatusValue, BookingStatusValue[]> = {
  NEW: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['SAMPLE_COLLECTED', 'CANCELLED'],
  SAMPLE_COLLECTED: ['IN_LAB'],
  IN_LAB: ['RESULT_READY'],
  RESULT_READY: ['DELIVERED'],
  DELIVERED: [],
  CANCELLED: [],
};

export const BOOKING_STATUS_LABELS: Record<BookingStatusValue, string> = {
  NEW: 'جديد',
  CONFIRMED: 'مؤكد',
  SAMPLE_COLLECTED: 'اتسحبت العينة',
  IN_LAB: 'في المعمل',
  RESULT_READY: 'النتيجة جاهزة',
  DELIVERED: 'اتسلمت',
  CANCELLED: 'ملغي',
};
