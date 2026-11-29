import { z } from 'zod';
import { egyptianMobileSchema } from '../phone.js';

/**
 * كل الإعدادات اللي الأدمن يقدر يغيرها، بقيمها الافتراضية.
 * public = بتظهر للموقع العام (بيانات التواصل وقواعد الحجز)
 */
export const SETTINGS = {
  'contact.phones': {
    schema: z.array(z.string().trim().min(3).max(20)).max(5),
    default: [] as string[],
    public: true,
  },
  'contact.whatsapp': { schema: egyptianMobileSchema, default: '+201000000000', public: true },
  'contact.email': { schema: z.email(), default: 'info@example.com', public: true },
  'contact.workingHoursText': { schema: z.string().trim().max(200), default: '', public: true },
  'booking.cancellationWindowHours': {
    schema: z.number().int().min(0).max(168),
    default: 6,
    public: true,
  },
  'booking.maxDaysAhead': { schema: z.number().int().min(1).max(90), default: 14, public: true },
  /** أقل وقت بين الحجز والميعاد (بالدقايق) */
  'booking.minLeadMinutes': {
    schema: z.number().int().min(0).max(1440),
    default: 60,
    public: true,
  },
  /** التذكير قبل الميعاد بكام ساعة */
  'booking.reminderHoursBefore': {
    schema: z.number().int().min(1).max(72),
    default: 24,
    public: false,
  },
  'booking.timezone': { schema: z.literal('Africa/Cairo'), default: 'Africa/Cairo', public: true },
  'results.linkValidityDays': {
    schema: z.number().int().min(1).max(30),
    default: 7,
    public: false,
  },
  'results.unopenedAlertDays': {
    schema: z.number().int().min(1).max(30),
    default: 2,
    public: false,
  },
  'privacy.policyVersion': {
    schema: z.string().trim().min(1).max(40),
    default: '2026-11-v1',
    public: true,
  },
} as const;

export type SettingKey = keyof typeof SETTINGS;
export type SettingsValues = { [K in SettingKey]: z.output<(typeof SETTINGS)[K]['schema']> };

export const SETTING_KEYS = Object.keys(SETTINGS) as SettingKey[];
export const PUBLIC_SETTING_KEYS = SETTING_KEYS.filter((k) => SETTINGS[k].public);

/** تعديل جزئي: أي مفتاح مش معروف بيترفض */
export const settingsPatchSchema = z
  .object(
    Object.fromEntries(SETTING_KEYS.map((k) => [k, SETTINGS[k].schema.optional()])) as {
      [K in SettingKey]: z.ZodOptional<(typeof SETTINGS)[K]['schema']>;
    },
  )
  .strict();
export type SettingsPatch = z.input<typeof settingsPatchSchema>;
