import { describe, expect, it } from 'vitest';
import { CsvResultImporter } from './result-importer.js';

describe('CsvResultImporter', () => {
  it('parses numeric and text values', () => {
    const csv =
      '﻿booking_code,test_code,value,unit\nrs-26-000001,hba1c,6.1,%\nRS-26-000001,URINE,Negative,\n';
    expect(new CsvResultImporter().parse(Buffer.from(csv))).toEqual([
      {
        bookingCode: 'RS-26-000001',
        testCode: 'HBA1C',
        valueNumeric: 6.1,
        valueText: null,
        unit: '%',
      },
      {
        bookingCode: 'RS-26-000001',
        testCode: 'URINE',
        valueNumeric: null,
        valueText: 'Negative',
        unit: null,
      },
    ]);
  });

  it('rejects incomplete rows and missing columns', () => {
    expect(() =>
      new CsvResultImporter().parse(
        Buffer.from('booking_code,test_code,value,unit\nRS-26-000001,HB,,'),
      ),
    ).toThrow(/Row 2/);
    expect(() => new CsvResultImporter().parse(Buffer.from('a,b\n1,2'))).toThrow(/booking_code/);
  });
});
