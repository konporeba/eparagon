// How the backup job proves to the Cloudflare Worker that it is really the one
// asking. Used by both sides, so they can never disagree.

const ECDSA = { name: 'ECDSA', namedCurve: 'P-256' };
const SIGN = { name: 'ECDSA', hash: 'SHA-256' };
/** A signature works for five minutes, in case the clocks differ a little. */
const VALID_FOR = 5 * 60_000;

export interface SigningKeys {
  public: string;
  private: JsonWebKey;
}

const text = (method: string, path: string, time: string, hash: string) =>
  new TextEncoder().encode(['eparagon-backup', method, path, time, hash].join('\n'));

const toBase64 = (data: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(data)));
const fromBase64 = (value: string) => Uint8Array.from(atob(value), (c) => c.charCodeAt(0));

export async function makeSigningKeys(): Promise<SigningKeys> {
  const pair = (await crypto.subtle.generateKey(ECDSA, true, ['sign', 'verify'])) as CryptoKeyPair;
  return {
    public: toBase64((await crypto.subtle.exportKey('raw', pair.publicKey)) as ArrayBuffer),
    private: await crypto.subtle.exportKey('jwk', pair.privateKey),
  };
}

export async function sha256(data: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** The headers for one request. `hash` belongs to the body, and is empty without one. */
export async function signed(keys: SigningKeys, method: string, path: string, hash = '', now = Date.now()) {
  const key = await crypto.subtle.importKey('jwk', keys.private, ECDSA, false, ['sign']);
  const time = String(now);
  const signature = toBase64(await crypto.subtle.sign(SIGN, key, text(method, path, time, hash)));
  return { 'x-backup-time': time, 'x-backup-hash': hash, 'x-backup-signature': signature };
}

export async function isSigned(publicKey: string, method: string, path: string, headers: Headers, now = Date.now()) {
  const time = headers.get('x-backup-time') ?? '';
  const signature = headers.get('x-backup-signature') ?? '';
  if (!publicKey || !/^\d{13}$/.test(time) || Math.abs(now - Number(time)) > VALID_FOR) return false;
  try {
    const key = await crypto.subtle.importKey('raw', fromBase64(publicKey), ECDSA, false, ['verify']);
    return await crypto.subtle.verify(
      SIGN, key, fromBase64(signature), text(method, path, time, headers.get('x-backup-hash') ?? ''),
    );
  } catch {
    return false;
  }
}
