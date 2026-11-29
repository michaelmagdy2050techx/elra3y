import type { BadgeTone } from '../components/feedback';

/** لون كل حالة حجز (نفس الألوان في الموقع ولوحة الإدارة) */
export const BOOKING_STATUS_TONES: Record<string, BadgeTone> = {
  NEW: 'warning',
  CONFIRMED: 'brand',
  SAMPLE_COLLECTED: 'navy',
  IN_LAB: 'navy',
  RESULT_READY: 'success',
  DELIVERED: 'neutral',
  CANCELLED: 'danger',
};

export const FLAG_TONES: Record<string, BadgeTone> = {
  LOW: 'warning',
  HIGH: 'danger',
  NORMAL: 'success',
  ABNORMAL: 'danger',
};

export const FLAG_LABELS: Record<string, string> = {
  LOW: 'أقل من الطبيعي',
  HIGH: 'أعلى من الطبيعي',
  NORMAL: 'طبيعي',
  ABNORMAL: 'غير طبيعي',
};
