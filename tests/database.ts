import { readdirSync, readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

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
  create schema net;
  create table net.calls (url text, headers jsonb);
  create function net.http_post(url text, headers jsonb, body jsonb) returns bigint language sql as
    $$ insert into net.calls values (url, headers) returning 1 $$;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
`;

/** A new database with every migration, like a new Supabase project. */
export async function emptyDatabase(): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(SUPABASE_STANDINS);
  // The schedules need extensions that only a real Supabase project has.
  for (const file of readdirSync('supabase/migrations').filter((f) => !f.includes('schedule')).sort())
    await db.exec(readFileSync(`supabase/migrations/${file}`, 'utf8'));
  return db;
}
