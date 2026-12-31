-- eParagon, step 6: a nightly copy outside Supabase.
--
-- The server function `backup` copies new photos and all details to the storage
-- of the Cloudflare Worker that hosts the app. It signs every request with its
-- own key, so the Worker needs only the public half and nobody handles a secret.
-- Private documents are included. Passwords, sign-ins and phones are not.

create table private.backup_settings (
  only_row boolean primary key default true check (only_row),
  function_url text,
  target_url text,
  public_key text,
  private_key jsonb,
  last_attempt_at timestamptz,
  last_success_at timestamptz,
  last_problem text,
  last_restore jsonb
);
insert into private.backup_settings default values;

-- Photos deleted in the app stay in the copy for 30 more days.
create table private.backup_gone (
  storage_path text primary key,
  noticed_at timestamptz not null default now()
);
revoke all on private.backup_settings, private.backup_gone from public, anon, authenticated;

create function private.wake_backup(instructions jsonb default '{}') returns void
language plpgsql security definer set search_path = '' as $$
declare
  s private.backup_settings;
begin
  update private.backup_settings set last_attempt_at = now() returning * into s;
  if s.function_url is not null then
    perform net.http_post(
      url := s.function_url,
      headers := jsonb_build_object('content-type', 'application/json', 'x-job-token', (select p.token from private.push_settings p)),
      body := instructions
    );
  end if;
end;
$$;

-- Runs every hour, so a failed or unfinished copy is tried again soon.
create function private.backup_if_due() returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from private.backup_settings s
    where s.target_url is not null and (s.last_success_at is null or s.last_success_at < now() - interval '23 hours')) then
    return false;
  end if;
  perform private.wake_backup();
  return true;
end;
$$;

-- For the app: when the last copy was made, and if that is too long ago.
create function public.backup_status() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('last', s.last_success_at,
    'late', s.target_url is not null and coalesce(s.last_success_at < now() - interval '3 days', false))
  from private.backup_settings s where private.my_member_id() is not null;
$$;

-- --------------------------------- only for the server function `backup`

create function public.backup_start(token text, new_public text default null, new_private jsonb default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_token(token);
  update private.backup_settings s set public_key = new_public, private_key = new_private
  where s.public_key is null and new_public is not null and new_private is not null;
  return (select jsonb_build_object('public', s.public_key, 'private', s.private_key, 'target', s.target_url)
          from private.backup_settings s);
end;
$$;

-- Compares the photos in the copy with the ones we have.
create function public.backup_plan(stored text[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  delete from private.backup_gone g
  where not (g.storage_path = any (stored)) or exists (select 1 from public.files f where f.storage_path = g.storage_path);
  insert into private.backup_gone (storage_path)
  select s.path from unnest(stored) as s (path)
  where not exists (select 1 from public.files f where f.storage_path = s.path)
  on conflict do nothing;
  return jsonb_build_object(
    'missing', (select coalesce(jsonb_agg(f.storage_path order by f.created_at), '[]') from public.files f
                where not (f.storage_path = any (stored))),
    'remove', (select coalesce(jsonb_agg(g.storage_path), '[]') from private.backup_gone g
               where g.noticed_at < now() - interval '30 days'));
end;
$$;

create function public.backup_data() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'version', 1,
    'made_at', now(),
    'households', (select coalesce(jsonb_agg(to_jsonb(h)), '[]') from public.households h),
    'members', (select coalesce(jsonb_agg(to_jsonb(m) - 'user_id'), '[]') from public.members m),
    'documents', (select coalesce(jsonb_agg(to_jsonb(d) order by d.created_at), '[]') from public.documents d),
    'files', (select coalesce(jsonb_agg(to_jsonb(f)), '[]') from public.files f),
    'products', (select coalesce(jsonb_agg(to_jsonb(p)), '[]') from public.products p),
    'deadlines', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.deadlines x));
$$;

create function public.backup_done(problem text) returns void
language sql security definer set search_path = '' as $$
  update private.backup_settings s
  set last_problem = problem, last_success_at = case when problem is null then now() else s.last_success_at end;
$$;

-- Brings back whole documents that are missing. Documents that still exist stay
-- as they are now. Returns the photos that have to be put back too.
create function public.backup_restore(copy jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  restored uuid[];
begin
  if copy ->> 'version' is distinct from '1' then
    raise exception 'Unknown copy version' using errcode = '22023';
  end if;
  insert into public.households select * from jsonb_populate_recordset(null::public.households, copy -> 'households')
  on conflict do nothing;
  insert into public.members select * from jsonb_populate_recordset(null::public.members, copy -> 'members')
  on conflict do nothing;
  with back as (
    insert into public.documents select * from jsonb_populate_recordset(null::public.documents, copy -> 'documents')
    on conflict do nothing returning id
  )
  select coalesce(array_agg(back.id), '{}') into restored from back;
  insert into public.files select * from jsonb_populate_recordset(null::public.files, copy -> 'files') f
  where f.document_id = any (restored);
  insert into public.products select * from jsonb_populate_recordset(null::public.products, copy -> 'products') p
  where p.document_id = any (restored);
  insert into public.deadlines select * from jsonb_populate_recordset(null::public.deadlines, copy -> 'deadlines') x
  where exists (select 1 from public.products p where p.id = x.product_id and p.document_id = any (restored));
  return jsonb_build_object(
    'documents', cardinality(restored),
    'files', (select coalesce(jsonb_agg(jsonb_build_object('path', f.storage_path, 'mime', f.mime_type)), '[]')
              from public.files f
              where not exists (select 1 from storage.objects o where o.bucket_id = 'documents' and o.name = f.storage_path)));
end;
$$;

create function public.backup_restored(result jsonb) returns void
language sql security definer set search_path = '' as $$
  update private.backup_settings set last_restore = result || jsonb_build_object('at', now());
$$;

-- ---------------------------------------------------------------- rights

revoke all on function private.wake_backup(jsonb), private.backup_if_due() from public, anon, authenticated;
revoke all on function public.backup_status() from public, anon;
grant execute on function public.backup_status() to authenticated;
revoke all on function public.backup_start(text, text, jsonb), public.backup_plan(text[]), public.backup_data(),
  public.backup_done(text), public.backup_restore(jsonb), public.backup_restored(jsonb) from public, anon, authenticated;
grant execute on function public.backup_start(text, text, jsonb), public.backup_plan(text[]), public.backup_data(),
  public.backup_done(text), public.backup_restore(jsonb), public.backup_restored(jsonb) to service_role;
