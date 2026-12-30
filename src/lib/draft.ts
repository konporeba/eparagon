import type { Details, Doc, ProductInput } from './documents';
import { parseAmount } from './format';
import type { TextKey } from './i18n';
import type { DocumentField, ProductField, Reading } from './reading';

export interface ProductDraft {
  key: string;
  id?: string;
  name: string;
  quantity: string;
  price: string;
  is_tracked: boolean;
  warranty: string;
  unsure: ProductField[];
}

/** What the form holds while someone is typing. Amounts stay text until saving. */
export interface Draft extends Omit<Details, 'total' | 'paid_by_id' | 'is_split' | 'shop_return_days'> {
  total: string;
  return_days: string;
  /** A member's id, 'split', or empty if unknown. */
  payer: string;
  products: ProductDraft[];
  unsure: DocumentField[];
}

/** Cheaper things rarely need a reminder. Anyone can still switch it on. */
const WORTH_TRACKING = 50;

const show = (amount: number | null, digits?: number) =>
  amount === null ? '' : (digits === undefined ? String(amount) : amount.toFixed(digits)).replace('.', ',');

export function newProduct(): ProductDraft {
  return { key: crypto.randomUUID(), name: '', quantity: '1', price: '', is_tracked: true, warranty: '', unsure: [] };
}

export function draftFrom(doc: Doc, myId: string): Draft {
  const { paid_by_id, is_split, total } = doc;
  const isNew = doc.status === 'draft';
  return {
    kind: doc.kind,
    visibility: doc.visibility,
    shop: doc.shop,
    purchased_on: doc.purchased_on,
    delivered_on: doc.delivered_on,
    channel: doc.channel ?? (isNew ? 'shop' : null),
    currency: doc.currency,
    invoice_number: doc.invoice_number,
    seller_nip: doc.seller_nip,
    buyer_nip: doc.buyer_nip,
    is_company_purchase: doc.is_company_purchase,
    buyer_id: doc.buyer_id ?? (isNew ? myId : null),
    payer: is_split ? 'split' : (paid_by_id ?? (isNew ? myId : '')),
    total: show(total, 2),
    return_days: show(doc.shop_return_days),
    products: doc.products.map((p) => ({
      key: p.id,
      id: p.id,
      name: p.name,
      quantity: show(p.quantity),
      price: show(p.price, 2),
      is_tracked: p.is_tracked,
      warranty: show(p.warranty_months),
      unsure: [],
    })),
    unsure: [],
  };
}

/** Fills the form with what Claude read. Choices only a person can make stay as they are. */
export function applyReading(draft: Draft, reading: Reading): Draft {
  return {
    ...draft,
    kind: reading.kind,
    shop: reading.shop,
    purchased_on: reading.purchased_on,
    currency: reading.currency,
    total: show(reading.total, 2),
    invoice_number: reading.invoice_number,
    seller_nip: reading.seller_nip,
    buyer_nip: reading.buyer_nip,
    unsure: reading.unsure,
    products: reading.products.map((p) => ({
      ...newProduct(),
      name: p.name,
      quantity: show(p.quantity),
      price: show(p.price, 2),
      is_tracked: p.price !== null && p.price >= WORTH_TRACKING,
      unsure: p.unsure,
    })),
  };
}

/** The products' sum, or null while a price is missing or isn't a number. */
export function sumOf(products: ProductDraft[]): number | null {
  if (products.length === 0) return null;
  let sum = 0;
  for (const { price } of products) {
    const amount = parseAmount(price);
    if (typeof amount !== 'number') return null;
    sum += amount;
  }
  return Math.round(sum * 100) / 100;
}

function parseQuantity(text: string): number | null {
  const clean = text.trim().replace(',', '.');
  if (!/^\d{1,6}(\.\d{1,3})?$/.test(clean) || Number(clean) === 0) return null;
  return Number(clean);
}

/** Whole numbers only. null when empty, undefined when it isn't one. */
export function parseWhole(text: string, most: number): number | null | undefined {
  const clean = text.trim();
  if (!clean) return null;
  const value = /^\d{1,4}$/.test(clean) ? Number(clean) : 0;
  return value >= 1 && value <= most ? value : undefined;
}

type Finished = { details: Details; products: ProductInput[] } | { error: TextKey };

export function finishDraft(draft: Draft): Finished {
  const total = parseAmount(draft.total);
  if (total === undefined) return { error: 'errorAmount' };

  const products: ProductInput[] = [];
  for (const p of draft.products) {
    const price = parseAmount(p.price);
    const quantity = parseQuantity(p.quantity);
    if (!p.name.trim()) return { error: 'errorProductName' };
    if (price === undefined || quantity === null) return { error: 'errorAmount' };
    const warranty_months = p.is_tracked ? parseWhole(p.warranty, 600) : null;
    if (warranty_months === undefined) return { error: 'errorDays' };
    products.push({
      ...(p.id && { id: p.id }),
      name: p.name.trim(),
      quantity,
      price,
      is_tracked: p.is_tracked,
      warranty_months,
    });
  }

  const nip = (value: string | null) => (value ?? '').replace(/[\s-]/g, '') || null;
  const isInvoice = draft.kind === 'invoice';
  const seller_nip = nip(draft.seller_nip);
  const buyer_nip = isInvoice ? nip(draft.buyer_nip) : null;
  if ([seller_nip, buyer_nip].some((n) => n !== null && !/^\d{10}$/.test(n))) return { error: 'errorNip' };

  const shop_return_days = draft.channel === 'shop' ? parseWhole(draft.return_days, 1000) : null;
  if (shop_return_days === undefined) return { error: 'errorDays' };

  const purchased_on = draft.purchased_on || null;
  const delivered_on = draft.channel === 'online' ? draft.delivered_on || null : null;
  if (purchased_on && delivered_on && delivered_on < purchased_on) return { error: 'errorDelivery' };

  return {
    products,
    details: {
      kind: draft.kind,
      visibility: draft.visibility,
      shop: draft.shop?.trim() || null,
      purchased_on,
      delivered_on,
      channel: draft.channel,
      shop_return_days,
      currency: draft.currency,
      total,
      invoice_number: isInvoice ? draft.invoice_number?.trim() || null : null,
      seller_nip,
      buyer_nip,
      is_company_purchase: buyer_nip !== null && draft.is_company_purchase,
      buyer_id: draft.buyer_id,
      paid_by_id: draft.payer && draft.payer !== 'split' ? draft.payer : null,
      is_split: draft.payer === 'split',
    },
  };
}
