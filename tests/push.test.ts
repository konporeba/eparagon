import { createECDH, createDecipheriv, hkdfSync, webcrypto } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { daysLeft, notification, productList } from '../supabase/functions/send-reminders/messages';
import { encrypt, fromBase64Url, makeServerKeys, signature, toBase64Url } from '../supabase/functions/send-reminders/webpush';

// The worked example from RFC 8291, appendix A.
const RFC = {
  text: 'When I grow up, I want to be a watermelon',
  device: { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' },
  salt: 'DGv6ra1nlYgDCS1FRnbzlw',
  senderPublic: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
  senderPrivate: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
  result: 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
};

describe('encrypting a notification', () => {
  it('matches the official example exactly', async () => {
    const point = fromBase64Url(RFC.senderPublic);
    const jwk = { kty: 'EC', crv: 'P-256', x: toBase64Url(point.slice(1, 33)), y: toBase64Url(point.slice(33)) };
    const curve = { name: 'ECDH', namedCurve: 'P-256' };
    const pair = {
      publicKey: await webcrypto.subtle.importKey('jwk', jwk, curve, true, []),
      privateKey: await webcrypto.subtle.importKey('jwk', { ...jwk, d: RFC.senderPrivate }, curve, true, ['deriveBits']),
    } as CryptoKeyPair;
    expect(toBase64Url(await encrypt(RFC.text, RFC.device, fromBase64Url(RFC.salt), pair))).toBe(RFC.result);
  });

  it('can be opened by the phone, with new keys every time', async () => {
    const phone = createECDH('prime256v1');
    phone.generateKeys();
    const auth = Buffer.alloc(16, 7);
    const text = JSON.stringify({ title: 'Zostały 3 dni na zwrot' });
    const sealed = Buffer.from(await encrypt(text, { p256dh: phone.getPublicKey('base64url'), auth: auth.toString('base64url') }));
    const salt = sealed.subarray(0, 16);
    const sender = sealed.subarray(21, 86);
    const info = Buffer.concat([Buffer.from('WebPush: info\0'), phone.getPublicKey(), sender]);
    const secret = Buffer.from(hkdfSync('sha256', phone.computeSecret(sender), auth, info, 32));
    const key = Buffer.from(hkdfSync('sha256', secret, salt, 'Content-Encoding: aes128gcm\0', 16));
    const nonce = Buffer.from(hkdfSync('sha256', secret, salt, 'Content-Encoding: nonce\0', 12));
    const open = createDecipheriv('aes-128-gcm', key, nonce);
    open.setAuthTag(sealed.subarray(-16));
    const plain = Buffer.concat([open.update(sealed.subarray(86, -16)), open.final()]);
    expect(plain.subarray(0, -1).toString()).toBe(text);
  });

  it('signs as the sender', async () => {
    const keys = await makeServerKeys();
    const header = await signature('https://web.push.apple.com/abc', keys, 'https://example.com', 0);
    const [, token, key] = header.match(/^vapid t=(.+), k=(.+)$/)!;
    const [head, claims, sign] = token.split('.');
    expect(JSON.parse(Buffer.from(claims, 'base64url').toString())).toEqual({ aud: 'https://web.push.apple.com', exp: 43200, sub: 'https://example.com' });
    const verifier = await webcrypto.subtle.importKey('raw', fromBase64Url(key), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    expect(await webcrypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, verifier, fromBase64Url(sign), Buffer.from(`${head}.${claims}`))).toBe(true);
  });
});

describe('the words of a reminder', () => {
  it.each([
    [0, 'Ostatni dzień na zwrot'], [1, 'Został 1 dzień na zwrot'], [3, 'Zostały 3 dni na zwrot'], [5, 'Zostało 5 dni na zwrot'],
    [12, 'Zostało 12 dni na zwrot'], [22, 'Zostały 22 dni na zwrot'], [30, 'Zostało 30 dni na zwrot'],
  ])('%i days in Polish', (days, text) => expect(daysLeft('shop_return', days, 'pl')).toBe(text));
  it('fits every kind of deadline', () => {
    expect(daysLeft('complaint', 7, 'pl')).toBe('Zostało 7 dni na reklamację');
    expect(daysLeft('warranty', 30, 'pl')).toBe('Zostało 30 dni gwarancji');
    expect(daysLeft('online_return', 1, 'en')).toBe('1 day left to return it');
    expect(daysLeft('warranty', 0, 'en')).toBe('Last day of warranty');
  });
  it('asks about the archive, and opens the question', () => {
    const message = { type: 'archive', document: 'd1', shop: 'Audiolux', products: ['Toster'] } as const;
    expect(notification({ ...message, products: ['Toster'] }, 'pl')).toEqual({
      title: 'Przenieść do archiwum?', body: 'Toster, Audiolux. Wszystkie terminy minęły.', path: '#/document/d1/archive', tag: 'd1-archive',
    });
  });
  it('names the products, shop and date', () => {
    const message = { type: 'deadline', document: 'd1', shop: 'Audiolux', kind: 'online_return', ends_on: '2027-01-02', days_left: 3, products: ['Słuchawki', 'Kabel'] } as const;
    expect(notification({ ...message, products: [...message.products] }, 'pl')).toEqual({
      title: 'Zostały 3 dni na zwrot', body: 'Słuchawki, Kabel, Audiolux. Termin: 2 stycznia.', path: '#/document/d1', tag: 'd1-online_return',
    });
    expect(notification({ ...message, shop: null, products: ['A', 'B', 'C'] }, 'en').body).toBe('A and 2 more. Until 2 January.');
    expect(productList(['A', 'B', 'C'], 'pl')).toBe('A i 2 inne');
  });
});
