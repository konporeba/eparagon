import { describe, expect, it } from 'vitest';
import { buildRequest, buildWarrantyRequest, checkReading, checkWarranty, explainFailure, isNip } from '../supabase/functions/read-document/reading';

const NOW = new Date('2026-12-30T20:00:00Z');
const product = (name: string, price: string, quantity = '1', unsure: string[] = []) => ({ name, price, quantity, unsure });
const good = {
  readable: true,
  kind: 'receipt',
  shop: ' DomoMarkt ',
  purchased_on: '2026-12-30',
  currency: 'PLN',
  total: '189,98',
  invoice_number: '',
  seller_nip: '526-030-02-91',
  buyer_nip: '',
  products: [product('Czajnik elektryczny', '149,99'), product('Listwa zasilająca', '39.99', '1', ['price'])],
  unsure: [],
};
const read = (changes: object) => checkReading({ ...good, ...changes }, NOW);

describe('checking what Claude read', () => {
  it('turns a clear receipt into clean values', () => {
    expect(read({})).toEqual({
      kind: 'receipt', shop: 'DomoMarkt', purchased_on: '2026-12-30', currency: 'PLN', total: 189.98,
      invoice_number: null, seller_nip: '5260300291', buyer_nip: null, unsure: [],
      products: [
        { name: 'Czajnik elektryczny', quantity: 1, price: 149.99, unsure: [] },
        { name: 'Listwa zasilająca', quantity: 1, price: 39.99, unsure: ['price'] },
      ],
    });
  });
  it('understands amounts in both styles', () => {
    expect(read({ total: '1 249,99 zł', products: [] })?.total).toBe(1249.99);
    expect(read({ total: '1,249.99', products: [] })?.total).toBe(1249.99);
    expect(read({ products: [product('Jabłka', '4,51', '0,452')] })?.products[0].quantity).toBe(0.452);
  });
  it('doubts a total that does not match the products', () => {
    expect(read({ total: '198,98' })?.unsure).toEqual(['total']);
    expect(read({ total: '' })?.unsure).toEqual(['total']);
  });
  it('doubts impossible dates and tax numbers', () => {
    expect(read({ purchased_on: '2026-02-30' })).toMatchObject({ purchased_on: null, unsure: ['purchased_on'] });
    expect(read({ purchased_on: '2027-03-01' })?.unsure).toEqual(['purchased_on']);
    expect(read({ seller_nip: '5260300292' })?.unsure).toEqual(['seller_nip']);
    expect(read({ seller_nip: '123' })).toMatchObject({ seller_nip: null, unsure: ['seller_nip'] });
  });
  it('asks for a missing invoice number, but only on an invoice', () => {
    expect(read({ kind: 'invoice' })?.unsure).toEqual(['invoice_number']);
    expect(read({ kind: 'invoice', invoice_number: 'FV/12/2026' })).toMatchObject({ invoice_number: 'FV/12/2026', unsure: [] });
  });
  it('refuses useless or broken answers', () => {
    for (const answer of [null, 'text', [], {}, { ...good, readable: false }, { ...good, shop: '', total: '', products: [] }])
      expect(checkReading(answer, NOW)).toBeNull();
    expect(read({ products: [null, 5, { name: '' }] })?.products).toEqual([]);
  });
  it('checks Polish tax numbers', () => {
    expect(isNip('5260300291')).toBe(true);
    expect(isNip('5260300290')).toBe(false);
  });
});

it('sends every page in order, photos and PDFs alike', () => {
  const request = buildRequest([{ mime: 'image/jpeg', base64: 'A' }, { mime: 'application/pdf', base64: 'B' }]);
  expect(request.messages[0].content.map((c) => c.type)).toEqual(['image', 'document', 'text']);
});

describe('checking a warranty card', () => {
  const two = [{ id: 'a' }, { id: 'b' }];
  const card = { readable: true, length: '24', unit: 'months', quote: 'Gwarancja 24 miesiące', product: '2', unsure: false };
  const check = (changes: object, products = two) => checkWarranty({ ...card, ...changes }, products);

  it('suggests months and the matching product', () => {
    expect(check({})).toEqual({ months: 24, product: 'b', quote: 'Gwarancja 24 miesiące', unsure: false });
    expect(check({ length: '3', unit: 'years' })?.months).toBe(36);
    expect(check({ length: '2,5', unit: 'years' })?.months).toBe(30);
  });
  it('leaves the product open when it is not clear, unless there is only one', () => {
    for (const product of ['', '0', '3', 'Mikser']) expect(check({ product })?.product).toBeNull();
    expect(check({ product: '' }, [{ id: 'a' }])?.product).toBe('a');
  });
  it('suggests nothing without a usable length', () => {
    for (const changes of [{ unit: 'none' }, { length: '' }, { length: '0' }, { length: '700' }, { length: '1,3' }, { length: 24 }])
      expect(check(changes)).toMatchObject({ months: null, quote: null, unsure: false });
  });
  it('marks doubts, also when the printed words are missing', () => {
    expect(check({ unsure: true })?.unsure).toBe(true);
    expect(check({ quote: '' })?.unsure).toBe(true);
  });
  it('refuses broken answers', () => {
    for (const answer of [null, 'text', {}, { ...card, readable: false }]) expect(checkWarranty(answer, two)).toBeNull();
  });
  it('tells Claude which products were bought and by whom', () => {
    const [text] = buildWarrantyRequest([], ['Mikser', 'Czajnik'], true).messages[0].content as { text: string }[];
    expect(text.text).toContain('1. Mikser\n2. Czajnik');
    expect(text.text).toContain('a company');
  });
});

it('explains why Claude did not answer', () => {
  expect(explainFailure(401, '')).toBe('setup');
  expect(explainFailure(400, 'Your credit balance is too low')).toBe('credit');
  expect(explainFailure(529, 'overloaded')).toBe('busy');
  expect(explainFailure(400, 'other')).toBe('failed');
});
