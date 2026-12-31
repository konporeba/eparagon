import { describe, expect, it } from 'vitest';
import type { Doc } from '../src/lib/documents';
import { findDuplicate } from '../src/lib/duplicates';
import { daysUntil, readyToArchive, upcoming } from '../src/lib/deadlines';
import { search, type Query } from '../src/lib/search';

const make = (id: string, changes: Partial<Doc>, products: [string, number | null][] = []): Doc => ({
  id, owner_id: 'm1', household_id: 'h', kind: 'receipt', visibility: 'shared', status: 'confirmed', shop: null,
  purchased_on: null, delivered_on: null, channel: null, shop_return_days: null, currency: 'PLN', total: null, invoice_number: null,
  seller_nip: null, buyer_nip: null, is_company_purchase: false, buyer_id: null, paid_by_id: null, is_split: false,
  archived_at: null, kept_on: null, created_at: '', files: [], ...changes,
  products: products.map(([name, price], i) => ({ id: `${id}-${i}`, position: i + 1, name, quantity: 1, price, is_tracked: false, warranty_months: null, deadlines: [] })),
});

const docs = [
  make('audio', { shop: 'Audiolux', purchased_on: '2026-12-17', total: 468, kind: 'invoice', invoice_number: 'FV/12/2026' }, [['Słuchawki bezprzewodowe', 429], ['Kabel USB-C', 39]]),
  make('domo', { shop: 'DomoMarkt', purchased_on: '2026-10-03', total: 1249.99 }, [['Odkurzacz', 1249.99]]),
  make('old', { shop: 'Żabka', purchased_on: '2025-12-30', total: 149.99, archived_at: '2026-01-01' }, [['Czajnik', 149.99]]),
  make('bare', { shop: 'Lumo', total: 89 }),
];
const find = (query: Partial<Query>) =>
  search(docs, { text: '', price: null, date: null, ...query }, '2026-12-30').map((h) => h.product?.name ?? h.doc.id);

describe('search', () => {
  it.each([
    ['', ['audio', 'domo', 'old', 'bare']],
    ['slu', ['Słuchawki bezprzewodowe']],
    ['SŁUCHAWKI audiolux', ['Słuchawki bezprzewodowe']],
    ['zabka', ['old']],
    ['149,99', ['old']],
    ['39 zł', ['Kabel USB-C']],
    ['1249.99', ['domo']],
    ['17.12.2026', ['audio']],
    ['grudzień 2026', ['audio']],
    ['grudnia', ['audio', 'old']],
    ['october', ['domo']],
    ['fv/12', ['audio']],
    ['kabel domomarkt', []],
  ])('"%s"', (text, result) => expect(find({ text })).toEqual(result));

  it('filters by price, on products first and totals as a fallback', () => {
    expect(find({ price: 'low' })).toEqual(['Kabel USB-C', 'bare']);
    expect(find({ price: 'middle' })).toEqual(['Słuchawki bezprzewodowe', 'Czajnik']);
    expect(find({ price: 'high' })).toEqual(['Odkurzacz']);
    expect(find({ price: 'low', text: 'audiolux' })).toEqual(['Kabel USB-C']);
  });
  it('filters by date', () => {
    expect(find({ date: 'month' })).toEqual(['audio']);
    expect(find({ date: 'year' })).toEqual(['audio', 'domo']);
    expect(find({ date: 'earlier' })).toEqual(['old']);
  });
});

describe('duplicates', () => {
  const entry = { id: 'new', shop: 'AUDIOLUX sp. z o.o.', seller_nip: null, purchased_on: '2026-12-17', total: 468, currency: 'PLN' };
  const twin = (changes: object) => findDuplicate({ ...entry, ...changes }, docs)?.id ?? null;
  it('finds the same purchase, even as a receipt and an invoice', () => {
    expect(twin({})).toBe('audio');
    expect(twin({ shop: null })).toBe('audio');
  });
  it('leaves different purchases alone', () => {
    expect(twin({ shop: 'DomoMarkt' })).toBeNull();
    expect(twin({ total: 468.01 })).toBeNull();
    expect(twin({ purchased_on: '2026-12-18' })).toBeNull();
    expect(twin({ total: null })).toBeNull();
    expect(twin({ id: 'audio' })).toBeNull();
    expect(twin({ currency: 'EUR' })).toBeNull();
  });
  it('trusts tax numbers over names, and skips unchecked documents', () => {
    const saved = make('s', { ...entry, id: 's', shop: 'Other name', seller_nip: '5260300291' });
    expect(findDuplicate({ ...entry, seller_nip: '5260300291' }, [saved])?.id).toBe('s');
    expect(findDuplicate({ ...entry, shop: 'Other name', seller_nip: '1111111111' }, [saved])).toBeNull();
    expect(findDuplicate({ ...entry, shop: 'Other name' }, [{ ...saved, status: 'draft' }])).toBeNull();
  });
});

it('lists the next deadlines, soonest first, one line per receipt and date', () => {
  const doc = make('a', {}, [['Headphones', 429], ['Cable', 39]]);
  doc.products.forEach((p) => p.deadlines.push({ kind: 'complaint', ends_on: '2027-01-20', is_calculated: true }));
  doc.products[0].deadlines.push({ kind: 'online_return', ends_on: '2027-01-02', is_calculated: true });
  doc.products[1].deadlines.push({ kind: 'warranty', ends_on: '2026-12-29', is_calculated: true }, { kind: 'online_return', ends_on: '2028-01-01', is_calculated: false });
  expect(upcoming([doc], 60, '2026-12-30').map((u) => [u.kind, u.days, u.products])).toEqual([
    ['online_return', 3, ['Headphones']],
    ['complaint', 21, ['Headphones', 'Cable']],
  ]);
  // The clocks change in between, which must not cost a day.
  expect(daysUntil('2027-04-01', '2027-03-01')).toBe(31);
});

describe('ready for the archive', () => {
  const doc = (changes: Partial<Doc>, days: string[]) => ({
    ...make('a', { status: 'confirmed', ...changes }),
    products: days.map((ends_on, i) => ({ deadlines: [{ kind: 'complaint', ends_on, is_calculated: true }], id: String(i) })),
  }) as unknown as Doc;
  it('waits for the last deadline of every product', () => {
    expect(readyToArchive(doc({}, ['2026-01-01', '2026-12-30']), '2026-12-30')).toBe(false);
    expect(readyToArchive(doc({}, ['2026-01-01', '2026-12-30']), '2026-12-31')).toBe(true);
    expect(readyToArchive(doc({}, []), '2026-12-31')).toBe(false);
  });
  it('does not ask again, unless a later deadline passes', () => {
    expect(readyToArchive(doc({ archived_at: '2026-12-31' }, ['2026-01-01']), '2026-12-31')).toBe(false);
    expect(readyToArchive(doc({ kept_on: '2026-01-02' }, ['2026-01-01']), '2026-12-31')).toBe(false);
    expect(readyToArchive(doc({ kept_on: '2026-01-02' }, ['2026-06-01']), '2026-12-31')).toBe(true);
  });
});
