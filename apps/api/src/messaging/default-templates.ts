/** النصوص الافتراضية للرسايل. الأدمن يقدر يعدلها من الإعدادات (جدول MessageTemplate). */
export const DEFAULT_TEMPLATES = [
  {
    key: 'otp',
    body: 'كود التحقق بتاعك في معمل الراعي الصالح: {{code}}. صالح لمدة {{minutes}} دقايق. متشاركوش مع حد.',
    providerTemplateName: 'alraei_otp',
  },
  {
    key: 'booking_confirmation',
    body: 'أهلاً {{name}}، حجزك اتأكد. كود الحجز: {{code}}. الميعاد: {{date}} في {{place}}. الإجمالي: {{total}}.',
    providerTemplateName: 'alraei_booking_confirmation',
  },
  {
    key: 'booking_reminder',
    body: 'أهلاً {{name}}، فاكرين معاك ميعاد التحليل بكرة {{date}}. التحضير: {{preparation}}',
    providerTemplateName: 'alraei_booking_reminder',
  },
  {
    key: 'result_ready',
    body: 'أهلاً {{name}}، نتيجة تحليلك جاهزة. افتحها من اللينك ده (هيطلب منك كود تحقق): {{link}}',
    providerTemplateName: 'alraei_result_ready',
  },
  {
    key: 'follow_up',
    body: 'أهلاً {{name}}، عدّى {{interval}} على آخر {{test}}. تحب تحجز ميعاد المتابعة؟ {{link}}',
    providerTemplateName: 'alraei_follow_up',
  },
] as const;

export type TemplateKey = (typeof DEFAULT_TEMPLATES)[number]['key'];

/** بيبدّل {{name}} بالقيم. أي متغير مش موجود بيفضل فاضي. */
export function renderTemplate(body: string, variables: Record<string, string>): string {
  return body.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key: string) => variables[key] ?? '');
}
