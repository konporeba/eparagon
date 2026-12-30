-- eParagon, step 3: reading documents with Claude, and saving the checked result.

-- One row per reading. Keeps a mistake or a stolen password from running up costs.
create table private.readings (
  id bigint generated always as identity primary key,
  household_id uuid not null references public.households (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index on private.readings (household_id, created_at);

-- Answers 'ok', 'limit' (40 readings in 24 hours) or 'not_found'.
create function public.start_reading(target uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  home uuid := private.my_household_id();
begin
  if home is null or not private.can_see_document(target) then
    return 'not_found';
  end if;
  -- One at a time per household, so two phones can't pass the limit together.
  perform 1 from public.households h where h.id = home for update;
  if (select count(*) from private.readings r
      where r.household_id = home and r.created_at > now() - interval '24 hours') >= 40 then
    return 'limit';
  end if;
  insert into private.readings (household_id) values (home);
  return 'ok';
end;
$$;

-- Saves the checked details and products together. Runs with the caller's own
-- rights, so the access rules still decide what may be changed. Products that
-- are already saved keep their id, because deadlines will hang on it.
create function public.save_document(target uuid, details jsonb, items jsonb) returns void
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
    currency text, total numeric, invoice_number text, seller_nip text, buyer_nip text,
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
      quantity = (i.value ->> 'quantity')::numeric, price = (i.value ->> 'price')::numeric, unsure_fields = '{}'
  from jsonb_array_elements(items) with ordinality as i (value, position)
  where p.id = (i.value ->> 'id')::uuid and p.document_id = target;

  insert into public.products (document_id, position, name, quantity, price)
  select target, i.position, trim(i.value ->> 'name'), (i.value ->> 'quantity')::numeric, (i.value ->> 'price')::numeric
  from jsonb_array_elements(items) with ordinality as i (value, position)
  where i.value ->> 'id' is null;
end;
$$;

revoke all on function public.start_reading(uuid) from public, anon;
revoke all on function public.save_document(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.start_reading(uuid) to authenticated;
grant execute on function public.save_document(uuid, jsonb, jsonb) to authenticated;
revoke all on private.readings from anon, authenticated;
