-- Supabase refuses updates without a WHERE that come through its API, even
-- inside a function. These two run that way.
create or replace function public.backup_done(problem text) returns void
language sql security definer set search_path = '' as $$
  update private.backup_settings s
  set last_problem = problem, last_success_at = case when problem is null then now() else s.last_success_at end
  where s.only_row;
$$;

create or replace function public.backup_restored(result jsonb) returns void
language sql security definer set search_path = '' as $$
  update private.backup_settings s set last_restore = result || jsonb_build_object('at', now()) where s.only_row;
$$;
