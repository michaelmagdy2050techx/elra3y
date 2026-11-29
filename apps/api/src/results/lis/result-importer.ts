/**
 * استيراد النتايج من نظام المعمل (LIS) بدل الإدخال اليدوي.
 * أي مصدر (API، أو ملفات HL7، أو CSV) بيطبّق الـ interface ده، والنتايج المستوردة
 * بتدخل نفس مسار الإدخال اليدوي (ResultsService.saveValues) وبتستنى اعتماد الكيميائي.
 */
export interface ImportedResult {
  bookingCode: string;
  /** كود التحليل في الكتالوج (LabTest.code) */
  testCode: string;
  valueNumeric: number | null;
  valueText: string | null;
  unit: string | null;
}

export interface ResultImporter {
  readonly source: string;
  parse(input: Buffer): ImportedResult[];
}

/**
 * مثال: ملف CSV بالأعمدة booking_code,test_code,value,unit
 * القيمة لو رقم بتتسجل رقمية، ولو نص بتتسجل نصية.
 */
export class CsvResultImporter implements ResultImporter {
  readonly source = 'csv';

  parse(input: Buffer): ImportedResult[] {
    const lines = input
      .toString('utf8')
      .replace(/^\uFEFF/, '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const [header, ...rows] = lines;
    const cols = (header ?? '').split(',').map((c) => c.trim().toLowerCase());
    const idx = (name: string) => {
      const i = cols.indexOf(name);
      if (i < 0) throw new Error(`Missing column ${name}`);
      return i;
    };
    const [code, test, value, unit] = [
      idx('booking_code'),
      idx('test_code'),
      idx('value'),
      idx('unit'),
    ];
    return rows.map((row, n) => {
      const cells = row.split(',').map((c) => c.trim());
      const raw = cells[value] ?? '';
      if (!cells[code] || !cells[test] || !raw) throw new Error(`Row ${n + 2} is incomplete`);
      const num = Number(raw);
      return {
        bookingCode: cells[code]!.toUpperCase(),
        testCode: cells[test]!.toUpperCase(),
        valueNumeric: Number.isFinite(num) ? num : null,
        valueText: Number.isFinite(num) ? null : raw,
        unit: cells[unit] || null,
      };
    });
  }
}
