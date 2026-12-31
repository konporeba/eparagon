import type { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { emptyDatabase } from './database';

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
  db = await emptyDatabase();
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

describe('reading and saving', () => {
  const save = (user: string, id: string, details: object, items: object[]) =>
    as(user, `select public.save_document($1, $2::jsonb, $3::jsonb)`, [id, JSON.stringify(details), JSON.stringify(items)]);
  const details = { kind: 'invoice', visibility: 'shared', shop: ' Audiolux ', purchased_on: '2026-12-17', delivered_on: '2026-12-19', channel: 'online', total: 468, seller_nip: '5260300291', invoice_number: 'FV/1' };
  const names = async () =>
    as(ANNA, `select id, name, position, price::float from public.products where document_id = $1 order by position`, [shared]);

  it('saves details and products together, and keeps the ids of saved products', async () => {
    const [old] = await names();
    await save(BOB, shared, { ...details, buyer_id: bob, is_split: true }, [
      { name: 'Kabel USB-C', quantity: 1, price: 39 },
      { id: old.id, name: 'Słuchawki', quantity: 1, price: 429 },
    ]);
    expect(await names()).toEqual([
      { id: expect.any(String), name: 'Kabel USB-C', position: 1, price: 39 },
      { id: old.id, name: 'Słuchawki', position: 2, price: 429 },
    ]);
    const [doc] = await as(ANNA, `select shop, status, is_split, total::float from public.documents where id = $1`, [shared]);
    expect(doc).toEqual({ shop: 'Audiolux', status: 'confirmed', is_split: true, total: 468 });
    await save(BOB, shared, details, [{ id: old.id, name: 'Słuchawki', quantity: 1, price: 429 }]);
    expect(await names()).toHaveLength(1);
  });
  it('saves nothing if one part is wrong', async () => {
    await expect(save(ANNA, shared, { ...details, shop: 'New' }, [{ name: '', quantity: 1 }])).rejects.toThrow(/check constraint/);
    await expect(save(ANNA, shared, { ...details, delivered_on: '2026-12-01' }, [])).rejects.toThrow(/check constraint/);
    expect((await as(ANNA, `select shop from public.documents where id = $1`, [shared]))[0].shop).toBe('Audiolux');
    expect(await names()).toHaveLength(1);
  });
  it('follows the same access rules', async () => {
    await expect(save(BOB, secret, details, [])).rejects.toThrow(/not found/);
    await expect(save(OTHER_HOME, shared, details, [])).rejects.toThrow(/not found/);
    await expect(save(BOB, shared, { ...details, visibility: 'private' }, [])).rejects.toThrow(/Only the owner/);
    const [mine] = await as(ANNA, `select id from public.products where document_id = $1`, [secret]);
    await save(BOB, shared, details, [{ id: mine.id, name: 'Hijack', quantity: 1, price: 1 }]);
    expect((await as(ANNA, `select name from public.products where id = $1`, [mine.id]))[0].name).toBe('Kettle');
  });
  it('limits readings to 40 a day per household', async () => {
    const start = async (user: string, id: string) => (await as(user, `select public.start_reading($1) as r`, [id]))[0].r;
    expect(await start(BOB, secret)).toBe('not_found');
    expect(await start(STRANGER, shared)).toBe('not_found');
    for (let i = 0; i < 40; i++) expect(await start(i % 2 ? ANNA : BOB, shared)).toBe('ok');
    expect(await start(ANNA, shared)).toBe('limit');
    await expect(as(ANNA, `delete from private.readings`)).rejects.toThrow(/permission denied/);
    await expect(as(null, `select public.start_reading($1)`, [shared])).rejects.toThrow(/permission denied/);
  });
});

describe('deadlines', () => {
  const save = (user: string, details: object, items: object[]) =>
    as(user, `select public.save_document($1, $2::jsonb, $3::jsonb)`, [shared, JSON.stringify({ kind: 'receipt', visibility: 'shared', shop: 'Audiolux', ...details }), JSON.stringify(items)]);
  const list = async () =>
    (await as(BOB, `select p.name || ' ' || x.kind || ' ' || x.ends_on as line from public.deadlines x join public.products p on p.id = x.product_id
      where p.document_id = $1 order by 1`, [shared])).map((r) => r.line);
  const thing = { name: 'Mixer', quantity: 1, price: 300, is_tracked: true, warranty_months: 36 };
  const bread = { name: 'Bread', quantity: 1, price: 5, is_tracked: false };

  it('works out the dates of an online purchase from the delivery', async () => {
    await save(ANNA, { channel: 'online', purchased_on: '2026-12-17', delivered_on: '2026-12-19', shop_return_days: 30 }, [thing, bread]);
    expect(await list()).toEqual(['Mixer complaint 2028-12-19', 'Mixer online_return 2027-01-02', 'Mixer warranty 2029-12-19']);
  });
  it('asks for the delivery date first, and handles shops and leap years', async () => {
    await save(ANNA, { channel: 'online', purchased_on: '2026-12-17' }, [{ ...thing, warranty_months: null }]);
    expect(await list()).toEqual(['Mixer complaint 2028-12-17']);
    await save(ANNA, { channel: 'shop', purchased_on: '2028-02-29', shop_return_days: 30 }, [{ ...thing, warranty_months: 12 }]);
    expect(await list()).toEqual(['Mixer complaint 2030-02-28', 'Mixer shop_return 2028-03-30', 'Mixer warranty 2029-02-28']);
  });
  it('drops consumer deadlines for a company purchase', async () => {
    await save(ANNA, { channel: 'online', purchased_on: '2026-12-17', delivered_on: '2026-12-19', is_company_purchase: true }, [thing]);
    expect(await list()).toEqual(['Mixer warranty 2029-12-19']);
  });
  it('keeps a date changed by hand until you go back to the calculated one', async () => {
    const online = { channel: 'online', purchased_on: '2026-12-17', delivered_on: '2026-12-19' };
    await save(ANNA, online, [{ ...thing, warranty_months: null }]);
    const [{ id }] = await as(ANNA, `select id from public.products where document_id = $1`, [shared]);
    const set = (user: string, day: string | null) => as(user, `select public.set_deadline($1, 'complaint', $2)`, [id, day]);
    await set(BOB, '2029-05-05');
    await save(ANNA, { ...online, delivered_on: '2026-12-20' }, [{ ...thing, id, warranty_months: null }]);
    expect(await list()).toEqual(['Mixer complaint 2029-05-05', 'Mixer online_return 2027-01-03']);
    await set(BOB, null);
    expect(await list()).toEqual(['Mixer complaint 2028-12-20', 'Mixer online_return 2027-01-03']);
    await expect(set(OTHER_HOME, '2029-05-05')).rejects.toThrow(/not found/);
    await save(ANNA, online, [{ ...thing, id, is_tracked: false }]);
    expect(await list()).toEqual([]);
  });
  it('saves a confirmed warranty length for one product', async () => {
    const online = { channel: 'online', purchased_on: '2026-12-17', delivered_on: '2026-12-19' };
    await save(ANNA, { ...online, is_company_purchase: true }, [{ ...bread, name: 'Mixer' }, bread]);
    const [{ id }] = await as(ANNA, `select id from public.products where document_id = $1 and name = 'Mixer'`, [shared]);
    const set = (user: string | null, months: number | null) => as(user, `select public.set_warranty($1, $2)`, [id, months]);
    await set(BOB, 24);
    expect(await list()).toEqual(['Mixer warranty 2028-12-19']);
    await as(BOB, `select public.set_deadline($1, 'warranty', '2030-01-01')`, [id]);
    await set(ANNA, 36);
    expect(await list()).toEqual(['Mixer warranty 2029-12-19']);
    for (const user of [OTHER_HOME, STRANGER]) await expect(set(user, 12)).rejects.toThrow(/not found/);
    await expect(set(null, 12)).rejects.toThrow(/permission denied/);
    for (const wrong of [0, 601]) await expect(set(ANNA, wrong)).rejects.toThrow(/check constraint/);
    await expect(set(ANNA, null)).rejects.toThrow(/missing/);
    expect(await list()).toEqual(['Mixer warranty 2029-12-19']);
  });
});

describe('reminders', () => {
  const keys = JSON.stringify({ p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) });
  const register = (user: string, name: string) =>
    as(user, `select public.register_device($1, $2::jsonb)`, [`https://web.push.apple.com/${name}`, keys]);
  const queue = async (day: string) => (await db.query<Row>(`select private.queue_reminders($1) as n`, [day])).rows[0].n;
  const waiting = async () =>
    (await db.query<Row>(`select m.display_name as who, o.message from private.outbox o join public.members m on m.id = o.member_id
      where o.status = 'queued' order by who, o.message ->> 'kind'`)).rows as { who: string; message: Record<string, unknown> }[];
  const clear = () => db.exec(`update private.outbox set status = 'sent'`);
  const token = async () => (await db.query<Row>(`select token from private.push_settings`)).rows[0].token as string;
  const saveTwo = (visibility: string) =>
    as(ANNA, `select public.save_document($1, $2::jsonb, $3::jsonb)`, [shared,
      JSON.stringify({ kind: 'receipt', visibility, shop: 'Audiolux', channel: 'online', purchased_on: '2026-12-17', delivered_on: '2026-12-19' }),
      JSON.stringify([{ name: 'Headphones', quantity: 1, price: 429, is_tracked: true }, { name: 'Cable', quantity: 1, price: 39, is_tracked: true }])]);

  it('accepts phones only from known push services', async () => {
    await register(ANNA, 'anna');
    await register(BOB, 'bob');
    await expect(as(BOB, `select public.register_device('https://evil.example/push.apple.com/', $1::jsonb)`, [keys])).rejects.toThrow(/check constraint/);
    await expect(as(BOB, `select public.register_device('https://web.push.apple.com/x', '{}')`)).rejects.toThrow(/Bad keys/);
    await expect(register(STRANGER, 'x')).rejects.toThrow(/Not a member/);
    expect(await count(ANNA, 'public.devices')).toBe(1);
  });
  it('sends one message per receipt and person, 5 days and 1 day before', async () => {
    await saveTwo('shared');
    expect(await queue('2026-12-27')).toBe(0);
    expect(await queue('2026-12-28')).toBe(2);
    expect(await waiting()).toEqual(['Anna', 'Bob'].map((who) => ({ who, message: {
      type: 'deadline', document: shared, shop: 'Audiolux', kind: 'online_return', ends_on: '2027-01-02', days_left: 5, products: ['Headphones', 'Cable'] } })));
    await clear();
    expect(await queue('2026-12-28')).toBe(0);
    expect(await queue('2026-12-30')).toBe(0);
    expect(await queue('2027-01-01')).toBe(2);
    expect(await queue('2027-01-02')).toBe(0);
    expect(await queue('2027-01-03')).toBe(0);
    await clear();
  });
  it('reminds about complaints 30 and 7 days before, and catches up', async () => {
    expect(await queue('2028-11-18')).toBe(0);
    expect(await queue('2028-11-25')).toBe(2);
    expect((await waiting())[0].message).toMatchObject({ kind: 'complaint', days_left: 24 });
    await clear();
    // Two for this receipt, and one for Anna's private one.
    expect(await queue('2028-12-12')).toBe(3);
    await clear();
  });
  it('starts again when the date changes', async () => {
    const [{ id }] = await as(ANNA, `select id from public.products where document_id = $1 and name = 'Cable'`, [shared]);
    await as(ANNA, `select public.set_deadline($1, 'online_return', '2027-01-10')`, [id]);
    expect(await queue('2027-01-05')).toBe(2);
    expect((await waiting())[0].message).toMatchObject({ products: ['Cable'], ends_on: '2027-01-10' });
    await clear();
  });
  it('keeps private documents and switched-off phones quiet', async () => {
    await saveTwo('private');
    expect(await queue('2026-12-28')).toBe(1);
    expect((await waiting()).map((w) => w.who)).toEqual(['Anna']);
    await clear();
    await as(ANNA, `update public.members set notify_phone = false where id = $1`, [anna]);
    expect(await queue('2027-01-01')).toBe(0);
    await as(ANNA, `update public.members set notify_phone = true where id = $1`, [anna]);
    await saveTwo('shared');
  });
  it('hands messages out once, and only with the secret token', async () => {
    const secretToken = await token();
    for (const call of [`public.job_take('wrong')`, `public.job_keys('wrong')`, `public.job_take(null)`, `public.job_done('', gen_random_uuid(), 'sent', '{}')`])
      await expect(as(null, `select ${call}`)).rejects.toThrow(/Not allowed/);
    await expect(as(ANNA, `select public.job_take($1)`, [secretToken])).rejects.toThrow(/permission denied/);
    await expect(as(ANNA, `select * from private.push_settings`)).rejects.toThrow(/permission denied/);

    await db.exec(`update private.push_settings set function_url = 'https://example.com/send'`);
    expect((await as(BOB, `select public.send_test_reminder() as r`))[0].r).toBe('ok');
    const calls = (await db.query<{ headers: Row }>(`select headers from net.calls`)).rows;
    expect(calls.at(-1)!.headers['x-job-token']).toBe(secretToken);

    const take = async () => (await as(null, `select public.job_take($1) as j`, [secretToken]))[0].j as { id: string; devices: { id: string }[] }[];
    const [item, ...others] = await take();
    expect(others).toEqual([]);
    expect(item).toMatchObject({ message: { type: 'test' }, language: 'en', devices: [{ endpoint: 'https://web.push.apple.com/bob' }] });
    expect(await take()).toEqual([]);
    await as(null, `select public.job_done($1, $2, 'failed', $3::uuid[])`, [secretToken, item.id, [item.devices[0].id]]);
    expect(await count(BOB, 'public.devices')).toBe(0);
    expect((await as(BOB, `select public.send_test_reminder() as r`))[0].r).toBe('no_device');
  });
  it('makes the push keys once and shows only the public one', async () => {
    const secretToken = await token();
    const store = async (name: string) =>
      (await as(null, `select public.job_keys($1, $2, '{"d": "secret"}') as k`, [secretToken, name]))[0].k;
    expect(await store('first')).toEqual({ public: 'first', private: { d: 'secret' } });
    expect(await store('second')).toMatchObject({ public: 'first' });
    expect((await as(ANNA, `select public.push_public_key() as k`))[0].k).toBe('first');
    expect((await as(STRANGER, `select public.push_public_key() as k`))[0].k).toBeNull();
  });
  it('allows five test messages an hour', async () => {
    const test = async () => (await as(ANNA, `select public.send_test_reminder() as r`))[0].r;
    for (let i = 0; i < 5; i++) expect(await test()).toBe('ok');
    expect(await test()).toBe('limit');
  });
});

describe('the archive', () => {
  const DAY = '2028-12-19';
  let doc: string;
  const ask = async (day: string) =>
    (await db.query<Row>(`select private.queue_archive_questions($1) as n`, [day])).rows[0].n;
  const set = (user: string, changes: string) => as(user, `update public.documents set ${changes} where id = $1 returning id`, [doc]);

  beforeAll(async () => {
    await db.exec(`delete from private.outbox; delete from public.devices; update public.documents set archived_at = now();`);
    for (const user of [ANNA, BOB])
      await as(user, `select public.register_device($1, $2)`, [
        `https://web.push.apple.com/archive-${user}`, JSON.stringify({ p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) }),
      ]);
    [{ id: doc }] = (await as(ANNA, `insert into public.documents (household_id, owner_id) values ($1, $2) returning id`, [home, anna])) as { id: string }[];
    await as(ANNA, `select public.save_document($1, $2, $3)`, [
      doc,
      JSON.stringify({ kind: 'receipt', visibility: 'shared', shop: 'Audiolux', purchased_on: '2026-12-17', delivered_on: '2026-12-19', channel: 'online' }),
      JSON.stringify([{ name: 'Mixer', quantity: 1, price: 429, is_tracked: true }]),
    ]);
  });

  it('asks every member once, the day after the last deadline', async () => {
    expect(await ask(DAY)).toBe(0);
    expect(await ask('2028-12-20')).toBe(2);
    expect(await ask('2028-12-21')).toBe(0);
    const { rows } = await db.query<Row>(`select message from private.outbox`);
    expect(rows[0].message).toEqual({ type: 'archive', document: doc, shop: 'Audiolux', products: ['Mixer'] });
  });
  it('stays quiet for old, kept, archived and private documents', async () => {
    const again = async (day: string) => {
      await db.exec(`delete from private.archive_asks`);
      return ask(day);
    };
    expect(await again('2029-02-01')).toBe(0);
    await set(BOB, `kept_on = '2028-12-20'`);
    expect(await again('2028-12-21')).toBe(0);
    // Kept early, before the last deadline was over, so the question still comes.
    await set(BOB, `kept_on = '2027-01-01'`);
    expect(await again('2028-12-21')).toBe(2);
    await set(BOB, `archived_at = now()`);
    expect(await again('2028-12-21')).toBe(0);
    await set(ANNA, `archived_at = null, kept_on = null, visibility = 'private'`);
    expect(await again('2028-12-21')).toBe(1);
    expect(await set(BOB, `archived_at = now()`)).toEqual([]);
    await as(ANNA, `delete from public.documents where id = $1`, [doc]);
  });
});
