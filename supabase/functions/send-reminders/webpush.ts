// Encrypts and signs a phone notification, following RFC 8291 (message
// encryption) and RFC 8292 (VAPID). Uses only the built-in Web Crypto.

const bytes = (text: string) => new TextEncoder().encode(text);

export function toBase64Url(data: ArrayBuffer | Uint8Array): string {
  let text = '';
  for (const byte of data instanceof Uint8Array ? data : new Uint8Array(data)) text += String.fromCharCode(byte);
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  const plain = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(plain, (c) => c.charCodeAt(0));
}

function join(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const all = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
}

async function derive(secret: Uint8Array<ArrayBuffer>, salt: Uint8Array<ArrayBuffer>, info: Uint8Array<ArrayBuffer>, length: number) {
  const key = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8));
}

const ECDH = { name: 'ECDH', namedCurve: 'P-256' };
const ECDSA = { name: 'ECDSA', namedCurve: 'P-256' };

export interface DeviceKeys {
  p256dh: string;
  auth: string;
}

/** The salt and key pair can be given for tests. Otherwise they are new every time. */
export async function encrypt(
  message: string,
  device: DeviceKeys,
  salt = crypto.getRandomValues(new Uint8Array(16)),
  pair?: CryptoKeyPair,
): Promise<Uint8Array<ArrayBuffer>> {
  const own = pair ?? ((await crypto.subtle.generateKey(ECDH, true, ['deriveBits'])) as CryptoKeyPair);
  const ownPublic = new Uint8Array(await crypto.subtle.exportKey('raw', own.publicKey));
  const devicePublic = fromBase64Url(device.p256dh);
  const deviceKey = await crypto.subtle.importKey('raw', devicePublic, ECDH, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: deviceKey }, own.privateKey, 256));

  const secret = await derive(shared, fromBase64Url(device.auth), join(bytes('WebPush: info\0'), devicePublic, ownPublic), 32);
  const key = await derive(secret, salt, join(bytes('Content-Encoding: aes128gcm\0')), 16);
  const nonce = await derive(secret, salt, join(bytes('Content-Encoding: nonce\0')), 12);

  const aes = await crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt']);
  // The 2 marks the last (and only) record.
  const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, join(bytes(message), new Uint8Array([2])));
  const recordSize = new Uint8Array([0, 0, 16, 0]); // 4096
  return join(salt, recordSize, new Uint8Array([ownPublic.length]), ownPublic, new Uint8Array(sealed));
}

export interface ServerKeys {
  public: string;
  private: JsonWebKey;
}

export async function makeServerKeys(): Promise<ServerKeys> {
  const pair = (await crypto.subtle.generateKey(ECDSA, true, ['sign', 'verify'])) as CryptoKeyPair;
  return {
    public: toBase64Url(await crypto.subtle.exportKey('raw', pair.publicKey)),
    private: await crypto.subtle.exportKey('jwk', pair.privateKey),
  };
}

/** Proves to the push service who is sending. */
export async function signature(endpoint: string, keys: ServerKeys, contact: string, now = Date.now()): Promise<string> {
  const part = (value: object) => toBase64Url(bytes(JSON.stringify(value)));
  const claims = { aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: contact };
  const text = `${part({ typ: 'JWT', alg: 'ES256' })}.${part(claims)}`;
  const key = await crypto.subtle.importKey('jwk', keys.private, ECDSA, false, ['sign']);
  const sign = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, bytes(text));
  return `vapid t=${text}.${toBase64Url(sign)}, k=${keys.public}`;
}

export type Delivery = 'sent' | 'gone' | 'retry' | 'refused';

export async function push(
  device: { endpoint: string; keys: DeviceKeys },
  message: string,
  keys: ServerKeys,
  contact: string,
): Promise<{ result: Delivery; status: number }> {
  const response = await fetch(device.endpoint, {
    method: 'POST',
    headers: {
      authorization: await signature(device.endpoint, keys, contact),
      'content-encoding': 'aes128gcm',
      'content-type': 'application/octet-stream',
      ttl: String(24 * 3600),
      urgency: 'normal',
    },
    body: await encrypt(message, device.keys),
    signal: AbortSignal.timeout(15_000),
    redirect: 'error',
  });
  await response.body?.cancel();
  const { status } = response;
  if (response.ok) return { result: 'sent', status };
  if (status === 404 || status === 410) return { result: 'gone', status };
  return { result: status === 429 || status >= 500 ? 'retry' : 'refused', status };
}
