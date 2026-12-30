import type { DeadlineKind } from '../../supabase/functions/send-reminders/messages';
import type { Doc } from './documents';
import { today } from './format';
import type { TextKey } from './i18n';

export const kindTexts: Record<DeadlineKind, TextKey> = {
  online_return: 'kindOnlineReturn',
  shop_return: 'kindShopReturn',
  complaint: 'kindComplaint',
  warranty: 'kindWarranty',
};

export function daysUntil(day: string, now = today()): number {
  return Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${now}T00:00:00Z`)) / 86_400_000);
}

export interface Upcoming {
  doc: Doc;
  kind: DeadlineKind;
  ends_on: string;
  days: number;
  products: string[];
}

/** Deadlines from today on, soonest first. Products of one receipt with the same date share a line. */
export function upcoming(docs: Doc[], withinDays: number, now = today()): Upcoming[] {
  const groups = new Map<string, Upcoming>();
  for (const doc of docs) {
    for (const product of doc.products) {
      for (const { kind, ends_on } of product.deadlines) {
        const days = daysUntil(ends_on, now);
        if (days < 0 || days > withinDays) continue;
        const key = `${doc.id} ${kind} ${ends_on}`;
        const group = groups.get(key);
        if (group) group.products.push(product.name);
        else groups.set(key, { doc, kind, ends_on, days, products: [product.name] });
      }
    }
  }
  return [...groups.values()].sort((a, b) => a.days - b.days);
}
