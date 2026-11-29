import { z } from 'zod';
import { BOOKING_STATUSES } from '../booking/schemas.js';
import { egyptianMobileSchema } from '../phone.js';
import { STAFF_ROLES } from '../roles.js';

const password = z.string().min(10, { message: 'الباسورد لازم يكون 10 حروف على الأقل' }).max(200);

export const staffCreateSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email({ message: 'الإيميل مش صحيح' })),
  fullName: z.string().trim().min(3).max(100),
  phone: egyptianMobileSchema.nullable().optional(),
  role: z.enum(STAFF_ROLES),
  branchIds: z.array(z.string().min(1)).max(50).default([]),
  password,
});
export type StaffCreateInput = z.input<typeof staffCreateSchema>;

export const staffUpdateSchema = z.object({
  fullName: z.string().trim().min(3).max(100).optional(),
  phone: egyptianMobileSchema.nullable().optional(),
  role: z.enum(STAFF_ROLES).optional(),
  branchIds: z.array(z.string().min(1)).max(50).optional(),
  isActive: z.boolean().optional(),
  password: password.optional(),
});
export type StaffUpdateInput = z.input<typeof staffUpdateSchema>;

export const adminBookingsQuerySchema = z.object({
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  status: z.enum(BOOKING_STATUSES).optional(),
  locationType: z.enum(['BRANCH', 'HOME']).optional(),
  branchId: z.string().optional(),
  q: z.string().trim().max(60).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
});
export type AdminBookingsQuery = z.input<typeof adminBookingsQuerySchema>;

export const bookingStatusChangeSchema = z.object({
  to: z.enum(['CONFIRMED', 'SAMPLE_COLLECTED', 'IN_LAB', 'DELIVERED']),
  note: z.string().trim().max(300).optional(),
});

export const assignTechnicianSchema = z.object({ technicianId: z.string().min(1).nullable() });

export const paymentUpdateSchema = z.object({ status: z.enum(['PAID', 'UNPAID', 'REFUNDED']) });

export const patientSearchSchema = z.object({
  q: z.string().trim().min(2).max(60),
});

export const dashboardQuerySchema = z.object({ branchId: z.string().optional() });

export const followUpRemindSchema = z.object({
  profileId: z.string().min(1),
  testId: z.string().min(1),
});

export const deletionModeSchema = z.object({
  mode: z.enum(['ANONYMIZE', 'HARD_DELETE']),
  note: z.string().trim().max(500).optional(),
});

export const dataRequestRejectSchema = z.object({ note: z.string().trim().min(3).max(500) });

export const ROLE_LABELS: Record<(typeof STAFF_ROLES)[number], string> = {
  RECEPTIONIST: 'موظف استقبال',
  HOME_TECHNICIAN: 'فني سحب منزلي',
  CHEMIST: 'كيميائي',
  BRANCH_MANAGER: 'مدير فرع',
  ADMIN: 'أدمن',
};
