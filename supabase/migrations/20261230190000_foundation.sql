-- eParagon, step 1: tables, access rules and private file storage.
--
-- Who can see what:
--   * Only members of a household can read anything, and only their own household.
--   * A document is shared with the household unless its owner makes it private.
--   * Files, products and deadlines follow the document they belong to.
--   * Households and members are created by the project owner, never from the app.

create schema if not exists private;
revoke all on schema private from public;

-- ---------------------------------------------------------------- tables

create table public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  created_at timestamptz not null default now()
);

create table public.members (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid unique references auth.users (id) on delete set null,
  email text not null check (email = lower(email)),
  display_name text not null check (char_length(display_name) between 1 and 40),
  language text not null default 'pl' check (language in ('pl', 'en')),
  notify_phone boolean not null default true,
  notify_email boolean not null default true,
  created_at timestamptz not null default now(),
  unique (email),
  unique (household_id, id)
);

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  owner_id uuid not null,
  kind text not null default 'receipt' check (kind in ('receipt', 'invoice')),
  visibility text not null default 'shared' check (visibility in ('shared', 'private')),
  -- draft: saved but not checked by a person yet
  status text not null default 'draft' check (status in ('draft', 'confirmed')),
  shop text,
  purchased_on date,
  delivered_on date,
  channel text check (channel in ('shop', 'online')),
  currency text not null default 'PLN' check (currency ~ '^[A-Z]{3}$'),
  total numeric(12, 2) check (total >= 0),
  invoice_number text,
  seller_nip text check (seller_nip ~ '^[0-9]{10}$'),
  buyer_nip text check (buyer_nip ~ '^[0-9]{10}$'),
  is_company_purchase boolean not null default false,
  buyer_id uuid,
  paid_by_id uuid,
  is_split boolean not null default false,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (delivered_on is null or purchased_on is null or delivered_on >= purchased_on),
  check (not (is_split and paid_by_id is not null)),
  foreign key (household_id, owner_id) references public.members (household_id, id),
  foreign key (household_id, buyer_id) references public.members (household_id, id),
  foreign key (household_id, paid_by_id) references public.members (household_id, id)
);

create table public.files (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents (id) on delete cascade,
  role text not null check (role in ('receipt', 'invoice', 'product', 'warranty_card')),
  -- Page order, so a long receipt can be several photos.
  page integer not null default 1 check (page between 1 and 100),
  storage_path text not null unique,
  mime_type text not null check (
    mime_type in ('image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf')
  ),
  size_bytes bigint not null check (size_bytes between 1 and 20971520),
  created_at timestamptz not null default now(),
  unique (document_id, role, page) deferrable initially immediate
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents (id) on delete cascade,
  position integer not null default 1,
  name text not null check (char_length(name) between 1 and 200),
  quantity numeric(10, 3) not null default 1 check (quantity > 0),
  price numeric(12, 2) check (price >= 0),
  -- Fields Claude could not read clearly, for example '{price}'.
  unsure_fields text[] not null default '{}' check (unsure_fields <@ array['name', 'quantity', 'price']),
  created_at timestamptz not null default now()
);

create table public.deadlines (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  kind text not null check (kind in ('online_return', 'shop_return', 'complaint', 'warranty')),
  ends_on date not null,
  is_calculated boolean not null default true,
  created_at timestamptz not null default now(),
  unique (product_id, kind)
);

create table public.reminders (
  id uuid primary key default gen_random_uuid(),
  deadline_id uuid not null references public.deadlines (id) on delete cascade,
  member_id uuid not null references public.members (id) on delete cascade,
  via text not null check (via in ('phone', 'email')),
  days_before integer not null check (days_before >= 0),
  status text not null default 'queued' check (status in ('queued', 'sent', 'failed')),
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  -- The same reminder is never sent twice.
  unique (deadline_id, member_id, via, days_before)
);

create table public.devices (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members (id) on delete cascade,
  endpoint text not null unique check (endpoint like 'https://%'),
  keys jsonb not null,
  created_at timestamptz not null default now()
);

create index on public.documents (household_id, purchased_on desc);
create index on public.documents (household_id, owner_id);
create index on public.documents (household_id, buyer_id);
create index on public.documents (household_id, paid_by_id);
create index on public.products (document_id, position);
create index on public.deadlines (ends_on);
create index on public.reminders (member_id);
create index on public.devices (member_id);

-- ------------------------------------------------------- helper functions

create function private.my_member_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select m.id from public.members m where m.user_id = (select auth.uid());
$$;

create function private.my_household_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select m.household_id from public.members m where m.user_id = (select auth.uid());
$$;

create function private.can_see_document(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.documents d
    join public.members m on m.household_id = d.household_id
    where d.id = target
      and m.user_id = (select auth.uid())
      and (d.visibility = 'shared' or d.owner_id = m.id)
  );
$$;

create function private.can_see_product(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.products p
    where p.id = target and private.can_see_document(p.document_id)
  );
$$;

-- File paths look like: <household id>/<document id>/<file id>.jpg
create function private.can_see_path(path text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  uuid_pattern constant text := '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
begin
  if path is null or path !~ ('^' || uuid_pattern || '/' || uuid_pattern || '/' || uuid_pattern || '\.[a-z]{3,4}$') then
    return false;
  end if;
  return split_part(path, '/', 1)::uuid = private.my_household_id()
    and private.can_see_document(split_part(path, '/', 2)::uuid);
end;
$$;

-- Some things must not change, and only the owner decides who sees a document.
create function private.guard_document() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.id <> old.id or new.household_id <> old.household_id or new.owner_id <> old.owner_id then
    raise exception 'A document cannot change its owner or household' using errcode = '42501';
  end if;
  if new.visibility <> old.visibility
     and (select auth.uid()) is not null
     and old.owner_id is distinct from private.my_member_id() then
    raise exception 'Only the owner can change who sees this document' using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create trigger guard_document before update on public.documents
for each row execute function private.guard_document();

-- A file record can only point to its own document's folder.
create function private.guard_file() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.documents d
    where d.id = new.document_id
      and new.storage_path like d.household_id::text || '/' || d.id::text || '/%'
  ) then
    raise exception 'The file path does not match its document' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger guard_file before insert or update on public.files
for each row execute function private.guard_file();

-- Connects a signed-in person to the member record created for their e-mail.
create function public.claim_membership() returns setof public.members
language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := (select auth.uid());
begin
  if caller is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;

  update public.members m
  set user_id = caller
  from auth.users u
  where u.id = caller
    and u.email_confirmed_at is not null
    and m.email = lower(u.email)
    and m.user_id is null;

  return query select m.* from public.members m where m.user_id = caller;
end;
$$;

-- Run once by the project owner in the SQL editor. The app cannot call it.
create function private.create_household(household_name text, people jsonb) returns uuid
language plpgsql set search_path = '' as $$
declare
  new_id uuid;
begin
  insert into public.households (name) values (household_name) returning id into new_id;
  insert into public.members (household_id, email, display_name, language)
  select new_id, lower(trim(p ->> 'email')), p ->> 'name', coalesce(p ->> 'language', 'pl')
  from jsonb_array_elements(people) p;
  return new_id;
end;
$$;

-- ----------------------------------------------------------- access rules

alter table public.households enable row level security;
alter table public.members enable row level security;
alter table public.documents enable row level security;
alter table public.files enable row level security;
alter table public.products enable row level security;
alter table public.deadlines enable row level security;
alter table public.reminders enable row level security;
alter table public.devices enable row level security;

revoke all on all tables in schema public from anon, authenticated;
revoke all on all functions in schema private from public, anon, authenticated;
revoke all on function public.claim_membership() from public, anon;

grant usage on schema private to authenticated;
grant execute on function private.my_member_id() to authenticated;
grant execute on function private.my_household_id() to authenticated;
grant execute on function private.can_see_document(uuid) to authenticated;
grant execute on function private.can_see_product(uuid) to authenticated;
grant execute on function private.can_see_path(text) to authenticated;
grant execute on function public.claim_membership() to authenticated;

grant select on public.households to authenticated;
grant select on public.members to authenticated;
grant update (display_name, language, notify_phone, notify_email) on public.members to authenticated;
grant select, insert, update, delete on public.documents to authenticated;
grant select, insert, update, delete on public.files to authenticated;
grant select, insert, update, delete on public.products to authenticated;
grant select, insert, update, delete on public.deadlines to authenticated;
grant select on public.reminders to authenticated;
grant select, insert, delete on public.devices to authenticated;
grant all on all tables in schema public to service_role;

create policy "members see their household" on public.households
for select to authenticated using (id = (select private.my_household_id()));

create policy "members see each other" on public.members
for select to authenticated using (household_id = (select private.my_household_id()));
create policy "members edit themselves" on public.members
for update to authenticated
using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "see shared and own documents" on public.documents
for select to authenticated using (
  household_id = (select private.my_household_id())
  and (visibility = 'shared' or owner_id = (select private.my_member_id()))
);
create policy "add own documents" on public.documents
for insert to authenticated with check (
  household_id = (select private.my_household_id())
  and owner_id = (select private.my_member_id())
);
create policy "edit visible documents" on public.documents
for update to authenticated
using (
  household_id = (select private.my_household_id())
  and (visibility = 'shared' or owner_id = (select private.my_member_id()))
)
with check (household_id = (select private.my_household_id()));
create policy "owners delete documents" on public.documents
for delete to authenticated using (owner_id = (select private.my_member_id()));

create policy "files follow the document" on public.files
for all to authenticated
using (private.can_see_document(document_id)) with check (private.can_see_document(document_id));
create policy "products follow the document" on public.products
for all to authenticated
using (private.can_see_document(document_id)) with check (private.can_see_document(document_id));
create policy "deadlines follow the product" on public.deadlines
for all to authenticated
using (private.can_see_product(product_id)) with check (private.can_see_product(product_id));

create policy "see own reminders" on public.reminders
for select to authenticated using (member_id = (select private.my_member_id()));

create policy "see own devices" on public.devices
for select to authenticated using (member_id = (select private.my_member_id()));
create policy "add own devices" on public.devices
for insert to authenticated with check (member_id = (select private.my_member_id()));
create policy "remove own devices" on public.devices
for delete to authenticated using (member_id = (select private.my_member_id()));

-- ----------------------------------------------------------- file storage

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'documents', 'documents', false, 20971520,
  array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf']
);

create policy "see files of visible documents" on storage.objects
for select to authenticated using (bucket_id = 'documents' and private.can_see_path(name));
create policy "add files to visible documents" on storage.objects
for insert to authenticated with check (bucket_id = 'documents' and private.can_see_path(name));
create policy "remove files of visible documents" on storage.objects
for delete to authenticated using (bucket_id = 'documents' and private.can_see_path(name));
