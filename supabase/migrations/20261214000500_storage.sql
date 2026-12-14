-- Private attachment bucket and team-scoped policies on storage.objects.
-- Object path convention: {team_id}/{card_id}/{filename}.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'card-attachments', 'card-attachments', false, 1048576,
  array['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'application/pdf', 'text/plain']
)
on conflict (id) do update set
  name = excluded.name,
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Malformed paths yield null segments, so the policies evaluate to false/null (denied), never a cast error.
create policy card_attachments_select on storage.objects for select to authenticated
  using (
    bucket_id = 'card-attachments'
    and private.is_team_member(private.try_uuid((storage.foldername(name))[1]))
  );
comment on policy card_attachments_select on storage.objects is 'Team members can read attachments under their team''s folder.';

create policy card_attachments_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'card-attachments'
    -- Canonical paths only: exactly two folders, each a lowercase hyphenated uuid (so reset cleanup can find them).
    and array_length(storage.foldername(name), 1) = 2
    and private.try_uuid((storage.foldername(name))[1])::text = (storage.foldername(name))[1]
    and private.try_uuid((storage.foldername(name))[2])::text = (storage.foldername(name))[2]
    and private.has_role_at_least(private.try_uuid((storage.foldername(name))[1]), 'member')
    and private.card_in_team(
      private.try_uuid((storage.foldername(name))[2]),
      private.try_uuid((storage.foldername(name))[1]))
  );
comment on policy card_attachments_insert on storage.objects is 'Owners and members can upload attachments to a card that belongs to the team in the path; paths must be exactly {team_uuid}/{card_uuid}/file with canonical lowercase uuids.';

create policy card_attachments_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'card-attachments'
    and (
      private.has_role_at_least(private.try_uuid((storage.foldername(name))[1]), 'owner')
      or owner_id = (select auth.uid())::text
    )
  );
comment on policy card_attachments_delete on storage.objects is 'Team owners can delete any attachment in their team; uploaders can delete their own.';
