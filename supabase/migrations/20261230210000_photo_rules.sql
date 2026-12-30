-- eParagon, step 2: photos are proof, so only the document's owner can delete them.
-- A file that was uploaded but never recorded (a failed save) can be cleaned up
-- by anyone who can see the document.

create function private.owns_document(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.documents d
    where d.id = target and d.owner_id = private.my_member_id()
  );
$$;

create function private.can_delete_path(path text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.can_see_path(path) then
    return false;
  end if;
  return private.owns_document(split_part(path, '/', 2)::uuid)
    or not exists (select 1 from public.files f where f.storage_path = path);
end;
$$;

revoke all on function private.owns_document(uuid) from public, anon;
revoke all on function private.can_delete_path(text) from public, anon;
grant execute on function private.owns_document(uuid) to authenticated;
grant execute on function private.can_delete_path(text) to authenticated;

drop policy "files follow the document" on public.files;
create policy "see files of visible documents" on public.files
for select to authenticated using (private.can_see_document(document_id));
create policy "add files to visible documents" on public.files
for insert to authenticated with check (private.can_see_document(document_id));
create policy "owners delete files" on public.files
for delete to authenticated using (private.owns_document(document_id));
-- Files are never changed after they are saved.
revoke update on public.files from authenticated;

drop policy "remove files of visible documents" on storage.objects;
create policy "owners delete stored files" on storage.objects
for delete to authenticated using (bucket_id = 'documents' and private.can_delete_path(name));
