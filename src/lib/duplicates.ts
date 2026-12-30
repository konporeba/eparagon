import type { Details, Doc } from './documents';
import { plain } from './search';

const letters = (shop: string | null) => plain(shop ?? '').replace(/[^a-z0-9]/g, '');

/** "Media Expert" and "MEDIA EXPERT sp. z o.o." are the same shop. */
function sameShop(a: Pick<Details, 'shop' | 'seller_nip'>, b: Pick<Details, 'shop' | 'seller_nip'>): boolean {
  if (a.seller_nip && b.seller_nip) return a.seller_nip === b.seller_nip;
  const [one, two] = [letters(a.shop), letters(b.shop)];
  if (!one || !two) return true; // Date and total already match, so better to ask.
  if (one === two) return true;
  return Math.min(one.length, two.length) >= 3 && (one.includes(two) || two.includes(one));
}

/**
 * Finds a saved document for what looks like the same purchase: same day, same
 * total, same shop. A receipt and an invoice for one purchase count too.
 */
export function findDuplicate(
  entry: Pick<Details, 'shop' | 'seller_nip' | 'purchased_on' | 'total' | 'currency'> & { id: string },
  docs: Doc[],
): Doc | null {
  if (!entry.purchased_on || entry.total === null) return null;
  return (
    docs.find(
      (doc) =>
        doc.id !== entry.id &&
        doc.status === 'confirmed' &&
        doc.purchased_on === entry.purchased_on &&
        doc.total === entry.total &&
        doc.currency === entry.currency &&
        sameShop(entry, doc),
    ) ?? null
  );
}
