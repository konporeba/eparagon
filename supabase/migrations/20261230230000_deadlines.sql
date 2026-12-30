-- eParagon, step 5: deadlines, and reminders on the phone.

alter table public.documents add column shop_return_days integer check (shop_return_days between 1 and 1000);
-- Nobody wants a reminder about bread, so each product says if it's worth tracking.
alter table public.products add column is_tracked boolean not null default false;
alter table public.products add column warranty_months integer check (warranty_months between 1 and 600);

-- --------------------------------------------------------------- deadlines

-- Works out the deadlines of one document. Dates changed by hand stay as they are.
create function private.refresh_deadlines(target uuid) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  create temporary table if not exists wanted_deadlines (product_id uuid, kind text, ends_on date) on commit drop;
  truncate pg_temp.wanted_deadlines;

  insert into pg_temp.wanted_deadlines
  select p.id, k.kind, k.ends_on
  from public.documents d
  join public.products p on p.document_id = d.id and p.is_tracked
  cross join lateral (values
    -- Fourteen days to change your mind, only for consumers buying online.
    ('online_return', case when d.channel = 'online' and not d.is_company_purchase then d.delivered_on + 14 end),
    -- Shops set this themselves.
    ('shop_return', case when d.channel = 'shop' then d.purchased_on + d.shop_return_days end),
    -- Two years to complain to the seller, only for consumers.
    ('complaint', case when not d.is_company_purchase
      then (coalesce(d.delivered_on, d.purchased_on) + interval '2 years')::date end),
    ('warranty', (coalesce(d.delivered_on, d.purchased_on) + make_interval(months => p.warranty_months))::date)
  ) as k (kind, ends_on)
  where d.id = target and k.ends_on is not null;

  delete from public.deadlines x
  using public.products p
  where p.id = x.product_id and p.document_id = target
    and (not p.is_tracked or (x.is_calculated and not exists (
      select 1 from pg_temp.wanted_deadlines w where w.product_id = x.product_id and w.kind = x.kind)));

  insert into public.deadlines as x (product_id, kind, ends_on)
  select w.product_id, w.kind, w.ends_on from pg_temp.wanted_deadlines w
  on conflict (product_id, kind) do update set ends_on = excluded.ends_on
    where x.is_calculated and x.ends_on <> excluded.ends_on;
end;
$$;

-- A new date means new reminders.
create function private.forget_reminders() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.reminders r where r.deadline_id = new.id;
  return null;
end;
$$;
create trigger forget_reminders after update of ends_on on public.deadlines
for each row when (new.ends_on <> old.ends_on) execute function private.forget_reminders();

-- Changes one date by hand, or goes back to the calculated one when day is null.
create function public.set_deadline(product uuid, deadline_kind text, day date) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  parent uuid := (select p.document_id from public.products p where p.id = product);
begin
  if parent is null then
    raise exception 'Product not found' using errcode = 'P0002';
  end if;
  if day is null then
    delete from public.deadlines x where x.product_id = product and x.kind = deadline_kind;
    perform private.refresh_deadlines(parent);
  else
    insert into public.deadlines (product_id, kind, ends_on, is_calculated)
    values (product, deadline_kind, day, false)
    on conflict (product_id, kind) do update set ends_on = excluded.ends_on, is_calculated = false;
  end if;
end;
$$;

-- The same as in step 3, plus the return period, tracking, warranty and deadlines.
create or replace function public.save_document(target uuid, details jsonb, items jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  update public.documents d set
    kind = x.kind,
    visibility = x.visibility,
    status = 'confirmed',
    shop = nullif(trim(x.shop), ''),
    purchased_on = x.purchased_on,
    delivered_on = x.delivered_on,
    channel = x.channel,
    shop_return_days = x.shop_return_days,
    currency = coalesce(x.currency, 'PLN'),
    total = x.total,
    invoice_number = nullif(trim(x.invoice_number), ''),
    seller_nip = x.seller_nip,
    buyer_nip = x.buyer_nip,
    is_company_purchase = coalesce(x.is_company_purchase, false),
    buyer_id = x.buyer_id,
    paid_by_id = x.paid_by_id,
    is_split = coalesce(x.is_split, false)
  from jsonb_to_record(details) as x (
    kind text, visibility text, shop text, purchased_on date, delivered_on date, channel text,
    shop_return_days integer, currency text, total numeric, invoice_number text, seller_nip text, buyer_nip text,
    is_company_purchase boolean, buyer_id uuid, paid_by_id uuid, is_split boolean
  )
  where d.id = target;
  if not found then
    raise exception 'Document not found' using errcode = 'P0002';
  end if;

  delete from public.products p
  where p.document_id = target
    and p.id not in (select (i ->> 'id')::uuid from jsonb_array_elements(items) i where i ->> 'id' is not null);

  update public.products p
  set position = i.position, name = trim(i.value ->> 'name'),
      quantity = (i.value ->> 'quantity')::numeric, price = (i.value ->> 'price')::numeric,
      is_tracked = coalesce((i.value ->> 'is_tracked')::boolean, false),
      warranty_months = (i.value ->> 'warranty_months')::integer, unsure_fields = '{}'
  from jsonb_array_elements(items) with ordinality as i (value, position)
  where p.id = (i.value ->> 'id')::uuid and p.document_id = target;

  insert into public.products (document_id, position, name, quantity, price, is_tracked, warranty_months)
  select target, i.position, trim(i.value ->> 'name'), (i.value ->> 'quantity')::numeric, (i.value ->> 'price')::numeric,
    coalesce((i.value ->> 'is_tracked')::boolean, false), (i.value ->> 'warranty_months')::integer
  from jsonb_array_elements(items) with ordinality as i (value, position)
  where i.value ->> 'id' is null;

  perform private.refresh_deadlines(target);
end;
$$;

-- ----------------------------------------------------------------- phones

-- Notifications may only go to the services that phones and browsers really use.
alter table public.devices add constraint devices_endpoint_known check (
  endpoint ~ '^https://([a-z0-9-]+\.)*(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)/'
  and char_length(endpoint) < 2000
);
drop policy "add own devices" on public.devices;
revoke insert on public.devices from authenticated;

-- A phone belongs to whoever signed in on it last.
create function public.register_device(device_endpoint text, device_keys jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.my_member_id();
begin
  if me is null then
    raise exception 'Not a member' using errcode = '42501';
  end if;
  if coalesce(device_keys ->> 'p256dh', '') !~ '^[A-Za-z0-9_-]{80,100}$'
     or coalesce(device_keys ->> 'auth', '') !~ '^[A-Za-z0-9_-]{20,30}$' then
    raise exception 'Bad keys' using errcode = '22023';
  end if;
  delete from public.devices x where x.endpoint = device_endpoint;
  -- Old subscriptions pile up when an app is added to the home screen again.
  delete from public.devices x where x.member_id = me and x.id not in (
    select y.id from public.devices y where y.member_id = me order by y.created_at desc limit 4);
  insert into public.devices (member_id, endpoint, keys)
  values (me, device_endpoint, jsonb_build_object('p256dh', device_keys ->> 'p256dh', 'auth', device_keys ->> 'auth'));
end;
$$;

-- -------------------------------------------------------------- sending

-- One row. The token proves to the sending function that the database called it.
-- The push keys are made by that function the first time it runs.
create table private.push_settings (
  only_row boolean primary key default true check (only_row),
  token text not null default gen_random_uuid()::text || gen_random_uuid()::text,
  function_url text,
  public_key text,
  private_key jsonb
);
insert into private.push_settings default values;

create table private.outbox (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members (id) on delete cascade,
  message jsonb not null,
  reminder_ids uuid[] not null default '{}',
  status text not null default 'queued' check (status in ('queued', 'sending', 'sent', 'failed')),
  attempts integer not null default 0,
  created_at timestamptz not null default now(),
  taken_at timestamptz
);
create index on private.outbox (status, created_at);
create index on private.outbox (member_id);
revoke all on private.push_settings, private.outbox from public, anon, authenticated;

create function private.wake_sender() returns void
language plpgsql security definer set search_path = '' as $$
declare
  s private.push_settings;
begin
  select * into s from private.push_settings;
  if s.function_url is not null then
    perform net.http_post(
      url := s.function_url,
      headers := jsonb_build_object('content-type', 'application/json', 'x-job-token', s.token),
      body := '{}'::jsonb
    );
  end if;
end;
$$;

-- Runs every morning. Returns: 5 days and 1 day before. Complaints and
-- warranties: 30 and 7 days before. A reminder that was missed, or a receipt
-- added late, is caught up on the next morning. One message covers all products
-- of a receipt with the same deadline.
create function private.queue_reminders(today date default (now() at time zone 'Europe/Warsaw')::date) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  made integer;
begin
  with due as (
    select x.id as deadline_id, x.kind, x.ends_on, p.name, p.position, d.id as document_id, d.shop, d.visibility,
      d.owner_id, d.household_id,
      (select min(t.days) from unnest(
        case when x.kind in ('online_return', 'shop_return') then array[5, 1] else array[30, 7] end
      ) as t (days) where t.days >= x.ends_on - today) as days_before
    from public.deadlines x
    join public.products p on p.id = x.product_id
    join public.documents d on d.id = p.document_id
    where x.ends_on >= today and x.ends_on <= today + 30 and d.archived_at is null
  ), added as (
    insert into public.reminders (deadline_id, member_id, via, days_before)
    select due.deadline_id, m.id, 'phone', due.days_before
    from due
    join public.members m on m.household_id = due.household_id
      and (due.visibility = 'shared' or m.id = due.owner_id)
    where due.days_before is not null and m.notify_phone
      and exists (select 1 from public.devices v where v.member_id = m.id)
    on conflict (deadline_id, member_id, via, days_before) do nothing
    returning id, deadline_id, member_id
  )
  insert into private.outbox (member_id, message, reminder_ids)
  select a.member_id,
    jsonb_build_object('type', 'deadline', 'document', due.document_id, 'shop', due.shop, 'kind', due.kind,
      'ends_on', due.ends_on, 'days_left', due.ends_on - today,
      'products', jsonb_agg(due.name order by due.position)),
    array_agg(a.id)
  from added a join due on due.deadline_id = a.deadline_id
  group by a.member_id, due.document_id, due.shop, due.kind, due.ends_on;
  get diagnostics made = row_count;

  -- Also try again what failed in the last two days.
  if made > 0 or exists (select 1 from private.outbox o
    where o.status in ('queued', 'sending') and o.created_at > now() - interval '2 days') then
    perform private.wake_sender();
  end if;
  delete from private.outbox o where o.created_at < now() - interval '60 days';
  return made;
end;
$$;

-- A test message to your own phones, at most five an hour.
create function public.send_test_reminder() returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.my_member_id();
begin
  if me is null or not exists (select 1 from public.devices v where v.member_id = me) then
    return 'no_device';
  end if;
  if (select count(*) from private.outbox o where o.member_id = me and o.message ->> 'type' = 'test'
      and o.created_at > now() - interval '1 hour') >= 5 then
    return 'limit';
  end if;
  insert into private.outbox (member_id, message) values (me, '{"type": "test"}');
  perform private.wake_sender();
  return 'ok';
end;
$$;

create function public.push_public_key() returns text
language sql stable security definer set search_path = '' as $$
  select s.public_key from private.push_settings s where private.my_member_id() is not null;
$$;

-- The three functions below are for the sending function only. They do nothing
-- without the secret token.
create function private.check_token(given text) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if given is null or not exists (select 1 from private.push_settings s where s.token = given) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
end;
$$;

create function public.job_keys(token text, new_public text default null, new_private jsonb default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_token(token);
  update private.push_settings s set public_key = new_public, private_key = new_private
  where s.public_key is null and new_public is not null and new_private is not null;
  return (select jsonb_build_object('public', s.public_key, 'private', s.private_key) from private.push_settings s);
end;
$$;

create function public.job_take(token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  result jsonb;
begin
  perform private.check_token(token);
  with taken as (
    update private.outbox o set status = 'sending', attempts = o.attempts + 1, taken_at = now()
    where o.id in (
      select q.id from private.outbox q
      where q.attempts < 5 and q.created_at > now() - interval '2 days'
        and (q.status = 'queued' or (q.status = 'sending' and q.taken_at < now() - interval '5 minutes'))
      order by q.created_at limit 50 for update skip locked)
    returning o.id, o.member_id, o.message
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'message', t.message, 'language', m.language,
    'devices', (select coalesce(jsonb_agg(jsonb_build_object('id', v.id, 'endpoint', v.endpoint, 'keys', v.keys)), '[]')
                from public.devices v where v.member_id = t.member_id))), '[]')
  into result
  from taken t join public.members m on m.id = t.member_id;
  return result;
end;
$$;

create function public.job_done(token text, message_id uuid, result text, gone uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_token(token);
  -- 'queued' means: try again later.
  update private.outbox o set status = result where o.id = message_id and result in ('sent', 'failed', 'queued');
  update public.reminders r set status = result, sent_at = case when result = 'sent' then now() end
  where result in ('sent', 'failed')
    and r.id = any ((select o.reminder_ids from private.outbox o where o.id = message_id)::uuid[]);
  -- The phone unsubscribed, or the app was removed from it.
  delete from public.devices v where v.id = any (gone);
end;
$$;

-- ---------------------------------------------------------------- rights

revoke all on all functions in schema private from public, anon;
revoke all on function private.forget_reminders(), private.wake_sender(), private.queue_reminders(date), private.check_token(text) from authenticated;
grant execute on function private.refresh_deadlines(uuid) to authenticated;

revoke all on function public.set_deadline(uuid, text, date) from public, anon;
revoke all on function public.register_device(text, jsonb) from public, anon;
revoke all on function public.send_test_reminder() from public, anon;
revoke all on function public.push_public_key() from public, anon;
grant execute on function public.set_deadline(uuid, text, date), public.register_device(text, jsonb),
  public.send_test_reminder(), public.push_public_key() to authenticated;

revoke all on function public.job_keys(text, text, jsonb), public.job_take(text), public.job_done(text, uuid, text, uuid[])
  from public, authenticated;
grant execute on function public.job_keys(text, text, jsonb), public.job_take(text), public.job_done(text, uuid, text, uuid[])
  to anon;
