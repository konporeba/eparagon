-- eParagon, step 6: put a document away once its last deadline has passed.

-- The day someone chose "Keep it active". The question comes back only if a later deadline passes.
alter table public.documents add column kept_on date;

-- Who was already asked, and about which last deadline.
create table private.archive_asks (
  document_id uuid not null references public.documents (id) on delete cascade,
  member_id uuid not null references public.members (id) on delete cascade,
  last_deadline date not null,
  primary key (document_id, member_id, last_deadline)
);
create index on private.archive_asks (member_id);
revoke all on private.archive_asks from public, anon, authenticated;

-- One question per person, from the day after the last deadline. Receipts whose
-- deadlines ended more than a week ago are only offered in the app.
create function private.queue_archive_questions(today date) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  made integer;
begin
  with ended as (
    select d.id, d.shop, d.visibility, d.owner_id, d.household_id, max(x.ends_on) as last_deadline,
      array_agg(distinct p.name) as products
    from public.documents d
    join public.products p on p.document_id = d.id
    join public.deadlines x on x.product_id = p.id
    where d.status = 'confirmed' and d.archived_at is null
    group by d.id
    having max(x.ends_on) < today and max(x.ends_on) >= today - 7
      and (d.kept_on is null or d.kept_on <= max(x.ends_on))
  ), asked as (
    insert into private.archive_asks (document_id, member_id, last_deadline)
    select e.id, m.id, e.last_deadline
    from ended e
    join public.members m on m.household_id = e.household_id
      and (e.visibility = 'shared' or m.id = e.owner_id)
    where m.notify_phone and exists (select 1 from public.devices v where v.member_id = m.id)
    on conflict do nothing
    returning document_id, member_id
  )
  insert into private.outbox (member_id, message)
  select a.member_id, jsonb_build_object('type', 'archive', 'document', e.id, 'shop', e.shop, 'products', to_jsonb(e.products))
  from asked a join ended e on e.id = a.document_id;
  get diagnostics made = row_count;
  return made;
end;
$$;

-- What the daily job runs. Questions go first, so one wake-up sends everything.
create function private.daily_messages() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'Europe/Warsaw')::date;
begin
  return private.queue_archive_questions(today) + private.queue_reminders(today);
end;
$$;

revoke all on function private.queue_archive_questions(date), private.daily_messages() from public, anon, authenticated;
