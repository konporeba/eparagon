import type { Language } from './i18n';

const locale = (language: Language) => (language === 'pl' ? 'pl-PL' : 'en-GB');

/** Dates are plain days (2026-12-30), so no time zone may shift them. */
export function formatDay(day: string, language: Language): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString(locale(language), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function formatMoney(amount: number, currency: string): string {
  const text = new Intl.NumberFormat('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount);
  return `${text} ${currency === 'PLN' ? 'zł' : currency}`;
}

/** Reads "1 249,99", "1249.99" or "149,99 zł". Returns undefined if it isn't an amount. */
export function parseAmount(text: string): number | null | undefined {
  const clean = text.replace(/zł|pln|\s/gi, '').replace(',', '.');
  if (clean === '') return null;
  return /^\d{1,10}(\.\d{1,2})?$/.test(clean) ? Number(clean) : undefined;
}

/** Today in the person's own time zone, as 2026-12-30. */
export function today(now = new Date()): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

export function pdfName(shop: string | null, day: string | null): string {
  const plain = (shop ?? '')
    .replace(/ł/g, 'l')
    .replace(/Ł/g, 'L')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9]+/g, ' ')
    .trim()
    .replace(/ /g, '-')
    .slice(0, 40);
  return ['eParagon', plain, day].filter(Boolean).join('-') + '.pdf';
}
