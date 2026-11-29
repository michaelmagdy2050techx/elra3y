/** الفلوس بتتخزن بالقرش. 1 جنيه = 100 قرش */
export const egpToPiasters = (egp: number): number => Math.round(egp * 100);

export function formatEgp(piasters: number, locale = 'ar-EG-u-nu-latn'): string {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'EGP',
    maximumFractionDigits: piasters % 100 === 0 ? 0 : 2,
  }).format(piasters / 100);
}
