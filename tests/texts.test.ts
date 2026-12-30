import { expect, it } from 'vitest';
import { texts, type TextKey } from '../src/lib/i18n';

const holes = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();

it('has every text in both languages, with the same gaps to fill', () => {
  expect(Object.keys(texts.pl).sort()).toEqual(Object.keys(texts.en).sort());
  for (const key of Object.keys(texts.en) as TextKey[]) {
    expect(texts.pl[key].trim(), key).not.toBe('');
    expect(holes(texts.pl[key]), key).toEqual(holes(texts.en[key]));
  }
});
