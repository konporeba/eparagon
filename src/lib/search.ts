import type { Doc, Product } from './documents';
import { today } from './format';

export type PriceRange = 'low' | 'middle' | 'high';
export type DateRange = 'month' | 'year' | 'earlier';

export interface Query {
  text: string;
  price: PriceRange | null;
  date: DateRange | null;
}

/** One line in the results: a product, or a whole document. */
export interface Hit {
  doc: Doc;
  product: Product | null;
}

/** Small letters without accents, so "slu" finds "Słuchawki". */
export function plain(text: string): string {
  return text
    .toLowerCase()
    .replace(/ł/g, 'l')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

const PRICE: Record<PriceRange, (amount: number) => boolean> = {
  low: (a) => a < 100,
  middle: (a) => a >= 100 && a <= 500,
  high: (a) => a > 500,
};

const DATE: Record<DateRange, (day: string, now: string) => boolean> = {
  month: (day, now) => day.slice(0, 7) === now.slice(0, 7),
  year: (day, now) => day.slice(0, 4) === now.slice(0, 4),
  earlier: (day, now) => day.slice(0, 4) < now.slice(0, 4),
};

/** An amount the ways people type it: 149,99 and 149.99, and 149 for 149,00. */
const amountWords = (amount: number | null) =>
  amount === null ? '' : `${amount.toFixed(2)} ${amount.toFixed(2).replace('.', ',')} ${amount}`;

/** A day the ways people type it: 30.12.2026, 2026-12-30, December, grudzień, grudnia. */
function dayWords(day: string | null): string {
  if (!day) return '';
  const date = new Date(`${day}T00:00:00Z`);
  const month = (locale: string, withDay: boolean) =>
    date.toLocaleDateString(locale, { month: 'long', timeZone: 'UTC', ...(withDay && { day: 'numeric' }) });
  const [y, m, d] = day.split('-');
  return [day, `${d}.${m}.${y}`, `${Number(d)}.${Number(m)}.${y}`, month('en-GB', false), month('pl-PL', false), month('pl-PL', true)].join(' ');
}

export function search(docs: Doc[], query: Query, now = today()): Hit[] {
  const wanted = plain(query.text).split(/\s+/).filter((word) => word && word !== 'zl');
  const inPrice = (amount: number | null) => !query.price || (amount !== null && PRICE[query.price](amount));

  return docs
    .filter((doc) => !query.date || (doc.purchased_on !== null && DATE[query.date](doc.purchased_on, now)))
    .flatMap((doc): Hit[] => {
      const about = plain(
        [doc.shop, dayWords(doc.purchased_on), doc.invoice_number, doc.seller_nip].filter(Boolean).join(' '),
      );
      const whole = `${about} ${amountWords(doc.total)}`;
      const documentFits = wanted.every((word) => whole.includes(word));
      // Without a price filter, a match on the shop or date needs one line, not one per product.
      if (documentFits && !query.price) return [{ doc, product: null }];

      const products = doc.products.filter((product) => {
        const line = `${about} ${plain(product.name)} ${amountWords(product.price)}`;
        return inPrice(product.price) && wanted.every((word) => line.includes(word));
      });
      if (products.length > 0) return products.map((product) => ({ doc, product }));
      return documentFits && inPrice(doc.total) ? [{ doc, product: null }] : [];
    })
    .sort((a, b) => (b.doc.purchased_on ?? '').localeCompare(a.doc.purchased_on ?? ''));
}
