-- eParagon: the warranty length read from the warranty card, after a person confirms it.

-- Saves the length for one product and works out its deadline again. A warranty
-- date changed by hand gives way, because someone has just confirmed a new length.
create function public.set_warranty(product uuid, months integer) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  parent uuid;
begin
  if months is null then
    raise exception 'Length missing' using errcode = '22023';
  end if;
  update public.products p set warranty_months = months, is_tracked = true
  where p.id = product returning p.document_id into parent;
  if parent is null then
    raise exception 'Product not found' using errcode = 'P0002';
  end if;
  -- Changed in place, so the same date never brings the same reminder twice.
  update public.deadlines x set is_calculated = true
  where x.product_id = product and x.kind = 'warranty' and not x.is_calculated;
  perform private.refresh_deadlines(parent);
end;
$$;
revoke all on function public.set_warranty(uuid, integer) from public, anon;
grant execute on function public.set_warranty(uuid, integer) to authenticated;
