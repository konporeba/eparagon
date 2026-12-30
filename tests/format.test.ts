import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { formatDay, formatMoney, parseAmount, pdfName, today } from '../src/lib/format';
import { joinAsPdf } from '../src/lib/pdf';

describe('amounts and dates', () => {
  it.each([
    ['149,99', 149.99],
    ['1 249,99 zł', 1249.99],
    ['1249.5', 1249.5],
    ['', null],
    ['12,999', undefined],
    ['-5', undefined],
    ['abc', undefined],
  ])('reads "%s"', (text, result) => expect(parseAmount(text)).toBe(result));

  it('writes money and days for people', () => {
    expect(formatMoney(149.9, 'PLN')).toBe('149,90 zł');
    expect(formatDay('2026-12-30', 'en')).toBe('30 Dec 2026');
    expect(formatDay('2026-12-30', 'pl')).toBe('30 gru 2026');
    expect(today(new Date(2026, 0, 5))).toBe('2026-01-05');
  });

  it('makes safe file names', () => {
    expect(pdfName('Łódź & Żabka / 24h', '2026-12-30')).toBe('eParagon-Lodz-Zabka-24h-2026-12-30.pdf');
    expect(pdfName(null, null)).toBe('eParagon.pdf');
  });
});

it('joins PDFs in order, with every page', async () => {
  const make = async (sizes: number[]) => {
    const pdf = await PDFDocument.create();
    sizes.forEach((h) => pdf.addPage([200, h]));
    const bytes = await pdf.save();
    return { bytes: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, mime: 'application/pdf' };
  };
  const joined = await PDFDocument.load(await joinAsPdf([await make([100, 200]), await make([300])], 'Test'));
  expect(joined.getPages().map((p) => p.getHeight())).toEqual([100, 200, 300]);
});
