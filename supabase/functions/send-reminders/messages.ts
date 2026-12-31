// The words of a reminder, in both languages. The app uses them too.

export type DeadlineKind = 'online_return' | 'shop_return' | 'complaint' | 'warranty';
export type Language = 'pl' | 'en';

export interface DeadlineMessage {
  type: 'deadline';
  document: string;
  shop: string | null;
  kind: DeadlineKind;
  ends_on: string;
  days_left: number;
  products: string[];
}
export interface ArchiveMessage {
  type: 'archive';
  document: string;
  shop: string | null;
  products: string[];
}
export type Message = DeadlineMessage | ArchiveMessage | { type: 'test' };

const isReturn = (kind: DeadlineKind) => kind === 'online_return' || kind === 'shop_return';

/** "3 days left to return it", "Zostały 3 dni na zwrot". */
export function daysLeft(kind: DeadlineKind, days: number, language: Language): string {
  if (language === 'pl') {
    const what = isReturn(kind) ? 'na zwrot' : kind === 'complaint' ? 'na reklamację' : 'gwarancji';
    if (days <= 0) return `Ostatni dzień ${what}`;
    if (days === 1) return `Został 1 dzień ${what}`;
    const few = days % 10 >= 2 && days % 10 <= 4 && !(days % 100 >= 12 && days % 100 <= 14);
    return `${few ? 'Zostały' : 'Zostało'} ${days} dni ${what}`;
  }
  const what = isReturn(kind) ? 'to return it' : kind === 'complaint' ? 'to complain to the seller' : 'of warranty';
  if (days <= 0) return `Last day ${what}`;
  return `${days} ${days === 1 ? 'day' : 'days'} left ${what}`;
}

/** "Headphones and 2 more" */
export function productList(products: string[], language: Language): string {
  const [first = '', ...rest] = products;
  if (rest.length === 0) return first;
  if (rest.length === 1) return `${first}, ${rest[0]}`;
  return language === 'pl' ? `${first} i ${rest.length} inne` : `${first} and ${rest.length} more`;
}

export interface Notification {
  title: string;
  body: string;
  /** Where a tap leads, inside the app. */
  path: string;
  /** A newer reminder with the same tag replaces the older one. */
  tag: string;
}

export function notification(message: Message, language: Language): Notification {
  if (message.type === 'test')
    return language === 'pl'
      ? { title: 'Powiadomienia działają', body: 'Tak będą wyglądać przypomnienia z eParagon.', path: '#/settings', tag: 'test' }
      : { title: 'Notifications work', body: 'This is what eParagon’s reminders will look like.', path: '#/settings', tag: 'test' };

  const what = [productList(message.products, language), message.shop].filter(Boolean).join(', ');
  if (message.type === 'archive')
    return {
      title: language === 'pl' ? 'Przenieść do archiwum?' : 'Time to archive?',
      body: language === 'pl' ? `${what}. Wszystkie terminy minęły.` : `${what}. All deadlines have passed.`,
      path: `#/document/${message.document}/archive`,
      tag: `${message.document}-archive`,
    };

  const day = new Date(`${message.ends_on}T00:00:00Z`).toLocaleDateString(language === 'pl' ? 'pl-PL' : 'en-GB', {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });
  return {
    title: daysLeft(message.kind, message.days_left, language),
    body: language === 'pl' ? `${what}. Termin: ${day}.` : `${what}. Until ${day}.`,
    path: `#/document/${message.document}`,
    tag: `${message.document}-${message.kind}`,
  };
}
