import type { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { makeCopy, restoreCopy, type Around } from '../supabase/functions/backup/copy';
import { isSigned, makeSigningKeys, signed, type SigningKeys } from '../supabase/functions/backup/signing';
import worker, { type Env, type Store } from '../worker';
import { emptyDatabase } from './database';

// The real job, the real Worker and the real database functions. Only the two
// storages are stand-ins that keep everything in memory.
type Bytes = Uint8Array<ArrayBuffer>;
const TARGET = 'https://app.test';
const HOME = '10000000-0000-4000-8000-000000000001';
const ANNA = '10000000-0000-4000-8000-00000000000a';
const DOC = (n: number) => `20000000-0000-4000-8000-00000000000${n}`;
const PATH = (n: number) => `${HOME}/${DOC(n)}/30000000-0000-4000-8000-00000000000${n}.jpg`;

let keys: SigningKeys;
const stored = new Map<string, { data: Bytes; metadata: { hash: string } }>();
const store: Store = {
  list: async ({ prefix, cursor }) => {
    // Small pages, to prove that more than one is read.
    const all = [...stored.keys()].filter((k) => k.startsWith(prefix)).sort();
    const from = Number(cursor ?? 0);
    return { keys: all.slice(from, from + 2).map((name) => ({ name })), list_complete: from + 2 >= all.length, cursor: String(from + 2) };
  },
  getWithMetadata: async (key) => {
    const found = stored.get(key);
    return { value: found ? new Response(found.data).body : null, metadata: found?.metadata };
  },
  put: async (key, value, { metadata }) => void stored.set(key, { data: new Uint8Array(await new Response(value).arrayBuffer()), metadata }),
  delete: async (key) => void stored.delete(key),
};
let env: Env;

function around(db: PGlite, photos: Map<string, Bytes>, now = Date.now): Around {
  return {
    target: TARGET, keys, now,
    request: ((url: string, init: RequestInit) => worker.fetch(new Request(url, init), env)) as typeof fetch,
    database: (name, values = {}) =>
      db.transaction(async (tx) => {
        await tx.exec('set local role service_role');
        const names = Object.keys(values);
        const given = Object.values(values).map((v) => (v === null || Array.isArray(v) || typeof v !== 'object' ? v : JSON.stringify(v)));
        const { rows } = await tx.query<{ r: unknown }>(`select public.${name}(${names.map((n, i) => `${n} => $${i + 1}`)}) as r`, given);
        return rows[0].r;
      }),
    download: async (path) => {
      const data = photos.get(path);
      if (!data) throw new Error('download');
      return data;
    },
    upload: async (path, data) => {
      photos.set(path, data);
      await db.query(`insert into storage.objects (bucket_id, name) values ('documents', $1)`, [path]);
    },
  };
}

async function addReceipt(db: PGlite, photos: Map<string, Bytes>, n: number, visibility = 'shared') {
  await db.query(`insert into public.documents (id, household_id, owner_id, visibility, status, shop) values ($1, $2, $3, $4, 'confirmed', $5)`, [DOC(n), HOME, ANNA, visibility, `Sklep ${n}`]);
  await db.query(`insert into public.files (document_id, role, storage_path, mime_type, size_bytes) values ($1, 'receipt', $2, 'image/jpeg', 4)`, [DOC(n), PATH(n)]);
  await db.query(`with p as (insert into public.products (document_id, name, price, is_tracked) values ($1, 'Żelazko', 149.99, true) returning id)
    insert into public.deadlines (product_id, kind, ends_on, is_calculated) select id, 'warranty', '2029-01-01', false from p`, [DOC(n)]);
  photos.set(PATH(n), new Uint8Array([n, 1, 2, 255]));
  await db.query(`insert into storage.objects (bucket_id, name) values ('documents', $1)`, [PATH(n)]);
}
const everything = async (db: PGlite) => {
  const { rows } = await db.query<{ d: Record<string, unknown> }>(`select public.backup_data() - 'made_at' as d`);
  return rows[0].d;
};

let db: PGlite;
const photos = new Map<string, Bytes>();

beforeAll(async () => {
  keys = await makeSigningKeys();
  env = { BACKUP: store, BACKUP_PUBLIC_KEY: keys.public };
  db = await emptyDatabase();
  await db.exec(`insert into public.households (id, name) values ('${HOME}', 'Home');
    insert into public.members (id, household_id, email, display_name) values ('${ANNA}', '${HOME}', 'anna@example.com', 'Anna');`);
  await addReceipt(db, photos, 1);
  await addReceipt(db, photos, 2, 'private');
  await addReceipt(db, photos, 3);
});

describe('the nightly copy', () => {
  it('copies all photos and details, then only what is new', async () => {
    expect(await makeCopy(around(db, photos))).toBeNull();
    expect([...stored.keys()].filter((k) => k.startsWith('files/'))).toHaveLength(3);
    await addReceipt(db, photos, 4);
    const loaded: string[] = [];
    const job = around(db, photos, () => Date.now() + 60_000);
    expect(await makeCopy({ ...job, download: (path) => (loaded.push(path), job.download(path)) })).toBeNull();
    expect(loaded).toEqual([PATH(4)]);
  });

  it('restores everything into an empty project', async () => {
    const fresh = await emptyDatabase();
    const newPhotos = new Map<string, Bytes>();
    expect(await restoreCopy(around(fresh, newPhotos))).toMatchObject({ documents: 4, photos: 4, photos_missing: 0 });
    expect(await everything(fresh)).toEqual(await everything(db));
    expect(newPhotos).toEqual(photos);
  });

  it('brings back a deleted receipt and leaves changed ones alone', async () => {
    const before = await everything(db);
    await db.query(`delete from public.documents where id = $1`, [DOC(1)]);
    await db.query(`delete from storage.objects where name = $1`, [PATH(1)]);
    photos.delete(PATH(1));
    await db.query(`update public.documents set shop = 'Nowa nazwa' where id = $1`, [DOC(3)]);
    await db.query(`delete from public.products where document_id = $1`, [DOC(3)]);
    expect(await restoreCopy(around(db, photos))).toMatchObject({ documents: 1, photos: 1 });
    expect(photos.get(PATH(1))).toEqual(new Uint8Array([1, 1, 2, 255]));
    const after = await everything(db);
    expect(after.products).toHaveLength((before.products as unknown[]).length - 1);
    expect(JSON.stringify(after.documents)).toContain('Nowa nazwa');
  });

  it('keeps deleted photos for 30 days', async () => {
    await db.query(`delete from public.documents where id = $1`, [DOC(4)]);
    expect(await makeCopy(around(db, photos))).toBeNull();
    expect(stored.has(`files/${PATH(4)}`)).toBe(true);
    await db.exec(`update private.backup_gone set noticed_at = now() - interval '31 days'`);
    expect(await makeCopy(around(db, photos))).toBeNull();
    expect(stored.has(`files/${PATH(4)}`)).toBe(false);
  });

  it('says so when a photo is missing, damaged or time runs out', async () => {
    await addReceipt(db, photos, 5);
    photos.delete(PATH(5));
    expect(await makeCopy(around(db, photos))).toBe('photos');
    photos.set(PATH(5), new Uint8Array([5]));
    let clock = Date.now();
    expect(await makeCopy(around(db, photos, () => (clock += 100_000)))).toBe('unfinished');
    expect(await makeCopy(around(db, photos))).toBeNull();
    for (const [key, value] of stored) if (key.startsWith('files/')) stored.set(key, { ...value, data: new Uint8Array([0]) });
    await expect(makeCopy(around(db, photos))).rejects.toThrow('damaged');
  });

  it('keeps the newest 30 copies of the details', async () => {
    const headers = async (path: string) => signed(keys, 'PUT', path);
    for (let day = 10; day < 45; day++) {
      const path = `/backup/data/20${day}-01-01T00-00-00.json`;
      await worker.fetch(new Request(TARGET + path, { method: 'PUT', headers: await headers(path), body: '{}' }), env);
    }
    const copies = [...stored.keys()].filter((k) => k.startsWith('data/')).sort();
    expect(copies).toHaveLength(30);
    expect(copies.at(-1)).toBe('data/2044-01-01T00-00-00.json');
  });
});

describe('who can reach the copy', () => {
  const ask = async (method: string, path: string, headers: HeadersInit = {}) =>
    (await worker.fetch(new Request(TARGET + path, { method, headers }), env)).status;
  it('refuses everyone without a fresh signature for exactly this request', async () => {
    expect(await ask('GET', '/backup/data')).toBe(403);
    expect(await ask('GET', '/backup/data', await signed(keys, 'GET', '/backup/data'))).toBe(200);
    expect(await ask('GET', '/backup/files', await signed(keys, 'GET', '/backup/data'))).toBe(403);
    expect(await ask('DELETE', '/backup/data', await signed(keys, 'GET', '/backup/data'))).toBe(403);
    expect(await ask('GET', '/backup/data', await signed(keys, 'GET', '/backup/data', '', Date.now() - 6 * 60_000))).toBe(403);
    expect(await ask('GET', '/backup/data', await signed(await makeSigningKeys(), 'GET', '/backup/data'))).toBe(403);
  });
  it('is closed while no key is set', async () =>
    expect(await isSigned('', 'GET', '/backup/data', new Headers(await signed(keys, 'GET', '/backup/data')))).toBe(false));
  it('stores nothing under odd names, and never deletes details on request', async () => {
    for (const path of ['/backup/files/a.jpg', '/backup/data/x.json', '/backup/other'])
      expect(await ask('PUT', path, await signed(keys, 'PUT', path))).toBe(404);
    const path = '/backup/data/2044-01-01T00-00-00.json';
    expect(await ask('DELETE', path, await signed(keys, 'DELETE', path))).toBe(405);
    expect(await ask('GET', '/anything')).toBe(404);
  });
  it('lets only the server run the backup functions', async () => {
    for (const role of ['anon', 'authenticated'])
      for (const call of [`backup_data()`, `backup_plan('{}')`, `backup_restore('{}')`, `backup_start('x')`, `backup_done(null)`])
        await expect(
          db.transaction(async (tx) => {
            await tx.exec(`set local role ${role}`);
            await tx.query(`select public.${call}`);
          }),
        ).rejects.toThrow(/permission denied/);
  });
  it('needs the token, and runs only when a copy is due', async () => {
    await expect(around(db, photos).database('backup_start', { token: 'wrong' })).rejects.toThrow(/Not allowed/);
    const due = async () => (await db.query<{ d: boolean }>(`select private.backup_if_due() as d`)).rows[0].d;
    await db.exec(`update private.backup_settings set function_url = 'https://f.test', target_url = null, last_success_at = null`);
    expect(await due()).toBe(false);
    await db.exec(`update private.backup_settings set target_url = 'https://app.test'`);
    expect(await due()).toBe(true);
    await around(db, photos).database('backup_done', { problem: null });
    expect(await due()).toBe(false);
    await around(db, photos).database('backup_done', { problem: 'photos' });
    await db.exec(`update private.backup_settings set last_success_at = now() - interval '24 hours'`);
    expect(await due()).toBe(true);
  });
});

it('never updates or deletes without a WHERE, which Supabase refuses through its API', async () => {
  const { rows } = await db.query<{ name: string; body: string }>(`
    select p.proname as name, p.prosrc as body from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosecdef`);
  const bad = rows.flatMap(({ name, body }) =>
    body
      .replace(/--.*$/gm, '')
      .split(';')
      .filter((statement) => /\b(update\s+[\w.]+(\s+\w+)?\s+set|delete\s+from)\b/i.test(statement) && !/\bwhere\b/i.test(statement))
      .map(() => name),
  );
  expect(rows.length).toBeGreaterThan(5);
  expect(bad).toEqual([]);
});
