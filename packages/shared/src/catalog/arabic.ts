/**
 * توحيد النص العربي للبحث: بيشيل التشكيل والتطويل، ويوحّد (أ إ آ → ا) و (ة → ه) و (ى → ي).
 * كده "صوره دم" تلاقي "صورة دم"، و"انزيم" تلاقي "إنزيم".
 */
export function normalizeArabic(input: string): string {
  return input
    .toLowerCase()
    .replace(/[ً-ْٰـ]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[\s\-_]+/g, ' ')
    .trim();
}

/** slug عربي نضيف للروابط: /tests/السكر-التراكمي */
export function slugify(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[ً-ْـ]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}
