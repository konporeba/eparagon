import { readdirSync, readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';

// Runs the real migrations in an in-memory Postgres, with small stand-ins for
// the parts of Supabase it depends on (roles, auth.users, storage.objects).
const SUPABASE_STANDINS = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated, service_role;
  create schema storage;
  create table storage.buckets (
    id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]
  );
  create table storage.objects (
    id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets (id), name text
  );
  alter table storage.objects enable row level security;
  grant usage on schema storage to authenticated;
  grant select, insert, delete on storage.objects to authenticated;
  grant usage on schema public to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
`;

const ANNA = '00000000-0000-4000-8000-00000000000a';
const BOB = '00000000-0000-4000-8000-00000000000b';
const STRANGER = '00000000-0000-4000-8000-00000000000c';
const OTHER_HOME = '00000000-0000-4000-8000-00000000000d';
const UNCONFIRMED = '00000000-0000-4000-8000-00000000000e';
const FILE_ID = '00000000-0000-4000-8000-0000000000f1';

let db: PGlite;
type Row = Record<string, unknown>;

async function as(user: string | null, sql: string, params: unknown[] = []): Promise<Row[]> {
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [user ?? '']);
    await tx.exec(`set local role ${user ? 'authenticated' : 'anon'}`);
    return (await tx.query<Row>(sql, params)).rows;
  });
}

const claim = (user: string) => as(user, 'select * from public.claim_membership()');
let home: string;
let anna: string;
let bob: string;
let shared: string;
let secret: string;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(SUPABASE_STANDINS);
  for (const file of readdirSync('supabase/migrations').sort())
    await db.exec(readFileSync(`supabase/migrations/${file}`, 'utf8'));
  await db.exec(`
    insert into auth.users values
      ('${ANNA}', 'Anna@example.com', now()), ('${BOB}', 'bob@example.com', now()),
      ('${STRANGER}', 'stranger@example.com', now()), ('${OTHER_HOME}', 'other@example.com', now()),
      ('${UNCONFIRMED}', 'late@example.com', null);
    select private.create_household('Home', '[
      {"email": "anna@example.com", "name": "Anna", "language": "en"},
      {"email": "bob@example.com", "name": "Bob"},
      {"email": "late@example.com", "name": "Late"}]');
    select private.create_household('Next door', '[{"email": "other@example.com", "name": "Other"}]');
  `);
  const [a] = await claim(ANNA);
  const [b] = await claim(BOB);
  await claim(OTHER_HOME);
  home = a.household_id as string;
  anna = a.id as string;
  bob = b.id as string;
  const add = `insert into public.documents (household_id, owner_id, shop, visibility) values ($1, $2, $3, $4) returning id`;
  shared = (await as(ANNA, add, [home, anna, 'DomoMarkt', 'shared']))[0].id as string;
  secret = (await as(ANNA, add, [home, anna, 'Gift shop', 'private']))[0].id as string;
  for (const id of [shared, secret]) {
    const [p] = await as(ANNA, `insert into public.products (document_id, name, price) values ($1, 'Kettle', 149.99) returning id`, [id]);
    await as(ANNA, `insert into public.deadlines (product_id, kind, ends_on) values ($1, 'complaint', '2028-12-30')`, [p.id]);
    const path = `${home}/${id}/${FILE_ID}.jpg`;
    await as(ANNA, `insert into storage.objects (bucket_id, name) values ('documents', $1)`, [path]);
    await as(ANNA, `insert into public.files (document_id, role, page, storage_path, mime_type, size_bytes) values ($1, 'receipt', 1, $2, 'image/jpeg', 1000)`, [id, path]);
  }
});

const TABLES = ['public.documents', 'public.products', 'public.deadlines', 'public.files', 'storage.objects'];
const count = async (user: string | null, table: string) =>
  Number((await as(user, `select count(*) as n from ${table}`))[0].n);

describe('signing in', () => {
  it('connects invited people to the same household', () => {
    expect(anna).not.toBe(bob);
  });
  it('gives a person without an invitation nothing', async () => {
    expect(await claim(STRANGER)).toEqual([]);
    expect(await count(STRANGER, 'public.members')).toBe(0);
    expect(await count(STRANGER, 'public.households')).toBe(0);
  });
  it('ignores an e-mail address that is not confirmed', async () => {
    expect(await claim(UNCONFIRMED)).toEqual([]);
  });
  it('does not let the app create a household', async () => {
    await expect(as(STRANGER, `select private.create_household('Mine', '[]')`)).rejects.toThrow(/permission denied/);
    await expect(as(STRANGER, `insert into public.households (name) values ('Mine')`)).rejects.toThrow(/permission denied/);
  });
});

describe('who sees what', () => {
  it.each(TABLES)('the owner sees shared and private rows in %s', async (t) => {
    expect(await count(ANNA, t)).toBe(2);
  });
  it.each(TABLES)('another member sees only shared rows in %s', async (t) => {
    expect(await count(BOB, t)).toBe(1);
  });
  it.each(TABLES)('strangers and other households see nothing in %s', async (t) => {
    expect(await count(STRANGER, t)).toBe(0);
    expect(await count(OTHER_HOME, t)).toBe(0);
  });
  it('refuses anyone who is not signed in', async () => {
    for (const t of TABLES.slice(0, 4)) await expect(count(null, t)).rejects.toThrow(/permission denied/);
    await expect(as(null, 'select * from public.claim_membership()')).rejects.toThrow(/permission denied/);
  });
});

describe('changing things', () => {
  it('lets another member correct a shared document', async () => {
    const rows = await as(BOB, `update public.documents set shop = 'DomoMarkt 2' where id = $1 returning shop`, [shared]);
    expect(rows).toEqual([{ shop: 'DomoMarkt 2' }]);
  });
  it('does not let another member touch a private document', async () => {
    expect(await as(BOB, `update public.documents set shop = 'x' where id = $1 returning id`, [secret])).toEqual([]);
    await expect(as(BOB, `insert into public.products (document_id, name) values ($1, 'x')`, [secret])).rejects.toThrow(/row-level security/);
  });
  it('lets only the owner change visibility or delete', async () => {
    await expect(as(BOB, `update public.documents set visibility = 'private' where id = $1`, [shared])).rejects.toThrow(/Only the owner/);
    expect(await as(BOB, `delete from public.documents where id = $1 returning id`, [shared])).toEqual([]);
  });
  it('stops documents from moving to another person or household', async () => {
    await expect(as(BOB, `update public.documents set owner_id = $1 where id = $2`, [bob, shared])).rejects.toThrow(/cannot change its owner/);
    await expect(as(BOB, `insert into public.documents (household_id, owner_id) values ($1, $2)`, [home, anna])).rejects.toThrow(/row-level security/);
    await expect(as(OTHER_HOME, `insert into public.documents (household_id, owner_id) values ($1, $2)`, [home, anna])).rejects.toThrow(/row-level security/);
  });
  it('lets people edit their own settings, not each other or their e-mail', async () => {
    expect(await as(BOB, `update public.members set language = 'en' where id = $1 returning language`, [bob])).toEqual([{ language: 'en' }]);
    expect(await as(BOB, `update public.members set language = 'pl' where id = $1 returning id`, [anna])).toEqual([]);
    await expect(as(BOB, `update public.members set email = 'x@example.com' where id = $1`, [bob])).rejects.toThrow(/permission denied/);
    await expect(as(BOB, `update public.members set household_id = gen_random_uuid() where id = $1`, [bob])).rejects.toThrow(/permission denied/);
  });
});

describe('files', () => {
  const upload = (user: string, path: string) =>
    as(user, `insert into storage.objects (bucket_id, name) values ('documents', $1)`, [path]);
  const addPage = (page: number) => {
    const path = `${home}/${shared}/00000000-0000-4000-8000-0000000001${String(page).padStart(2, '0')}.jpg`;
    return as(BOB, `insert into public.files (document_id, role, page, storage_path, mime_type, size_bytes) values ($1, 'receipt', $2, $3, 'image/jpeg', 1000) returning page`, [shared, page, path]);
  };
  it('keeps several photos of a long receipt in order', async () => {
    await addPage(3);
    await addPage(2);
    const rows = await as(ANNA, `select page from public.files where document_id = $1 and role = 'receipt' order by page`, [shared]);
    expect(rows.map((r) => r.page)).toEqual([1, 2, 3]);
    await expect(addPage(2)).rejects.toThrow(/duplicate key/);
  });
  it('keeps a private folder closed and rejects odd paths', async () => {
    await expect(upload(BOB, `${home}/${secret}/${FILE_ID}.png`)).rejects.toThrow(/row-level security/);
    await expect(upload(OTHER_HOME, `${home}/${shared}/${FILE_ID}.png`)).rejects.toThrow(/row-level security/);
    for (const path of ['photo.jpg', `../${shared}/x.jpg`, `${home}/${shared}/../x.jpg`, `${home}/not-an-id/${FILE_ID}.jpg`])
      await expect(upload(ANNA, path)).rejects.toThrow(/row-level security/);
  });
  it('does not let a file record point to another document', async () => {
    await expect(
      as(BOB, `insert into public.files (document_id, role, page, storage_path, mime_type, size_bytes) values ($1, 'product', 1, $2, 'image/jpeg', 1000)`, [shared, `${home}/${secret}/${FILE_ID}.webp`]),
    ).rejects.toThrow(/does not match its document/);
  });
  it('lets only the owner delete saved photos', async () => {
    const path = `${home}/${shared}/${FILE_ID}.jpg`;
    const drop = `delete from storage.objects where name = $1 returning name`;
    expect(await as(BOB, drop, [path])).toEqual([]);
    expect(await as(BOB, `delete from public.files where storage_path = $1 returning id`, [path])).toEqual([]);
    expect(await as(ANNA, drop, [path])).toHaveLength(1);
  });
  it('lets another member clean up after a failed upload', async () => {
    const path = `${home}/${shared}/00000000-0000-4000-8000-000000000999.jpg`;
    await upload(BOB, path);
    expect(await as(OTHER_HOME, `delete from storage.objects where name = $1 returning name`, [path])).toEqual([]);
    expect(await as(BOB, `delete from storage.objects where name = $1 returning name`, [path])).toHaveLength(1);
  });
  it('never changes a saved file record', async () => {
    await expect(as(ANNA, `update public.files set page = 9`)).rejects.toThrow(/permission denied/);
  });
});
