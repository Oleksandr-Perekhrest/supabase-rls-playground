-- Hardening: Plan 1 follow-ups.
--
-- This migration supersedes the comment next to `alter default privileges` in
-- 20261214000100_core_schema.sql. That statement only revoked a grant that never existed
-- for anon/authenticated in schema public; it never stripped PUBLIC's default EXECUTE on
-- new functions, so every function created later was still callable by API roles.

-- 1. Functions created by postgres are no longer executable by PUBLIC by default.
alter default privileges for role postgres revoke execute on functions from public;
-- Already the current state (the default ACL for postgres in public is {postgres=X,service_role=X});
-- kept as explicit documentation, it changes nothing.
alter default privileges for role postgres in schema public revoke execute on functions from anon, authenticated;

-- 2. team_invites: clients may only choose the team and the role. The token, expiry, creator
--    and usage columns are server-controlled (created_by keeps its auth.uid() default and the
--    insert policy still checks it). accept-invite must never trust invite columns from a client.
revoke insert on public.team_invites from anon, authenticated;
grant insert (team_id, role) on public.team_invites to authenticated;

-- 3. API roles never need TRUNCATE / REFERENCES / TRIGGER. The first statement covers
--    existing tables, the second covers tables created later (pg_default_acl still grants
--    arwdDxtm on future tables otherwise).
revoke truncate, references, trigger on all tables in schema public from anon, authenticated;
alter default privileges for role postgres in schema public revoke truncate, references, trigger on tables from anon, authenticated;

-- 4. Boards: split the select policy. The old boards_select called private.can_read_board(id),
--    which looks the board up in public.boards by id. A row being inserted is not visible to
--    that lookup yet, so a member's INSERT ... RETURNING failed with 42501. Both new policies
--    read the row's own columns instead. They are two policies rather than one `or`, because
--    anon has no execute on private.is_team_member and Postgres does not guarantee
--    short-circuit evaluation. private.can_read_board stays: other policies still use it.
drop policy boards_select on public.boards;

create policy boards_select_public on public.boards for select to anon, authenticated
  using (is_public);
comment on policy boards_select_public on public.boards is 'Anyone, including logged-out visitors, can see public boards.';

create policy boards_select_member on public.boards for select to authenticated
  using (private.is_team_member(team_id));
comment on policy boards_select_member on public.boards is 'Team members can see their team''s boards. Reads the row''s own team_id (not a lookup by id), so INSERT ... RETURNING works for members.';

-- 5. Storage: the uploader branch of the delete policy now also requires current membership
--    (member or owner) in the team from the path, so a former member can't delete old uploads.
--    Insert side: owner_id is set by the Storage API from the caller's JWT, and the storage
--    schema is not exposed through PostgREST, so clients can't spoof it; no insert policy change.
drop policy card_attachments_delete on storage.objects;

create policy card_attachments_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'card-attachments'
    and (
      private.has_role_at_least(private.try_uuid((storage.foldername(name))[1]), 'owner')
      or (
        owner_id = (select auth.uid())::text
        and private.has_role_at_least(private.try_uuid((storage.foldername(name))[1]), 'member')
      )
    )
  );
comment on policy card_attachments_delete on storage.objects is 'Team owners can delete any attachment in their team; uploaders can delete their own while they are still a member or owner of that team.';

-- 6. activity_log is written only by triggers and log_denied_attempt (security definer);
--    profiles rows come only from the signup trigger.
revoke insert, update, delete on public.activity_log from anon, authenticated;
revoke insert on public.profiles from anon, authenticated;

-- 7. Last-owner race: two co-owners removing each other at the same time could both pass
--    the "another owner exists" check. Locking the team row serializes concurrent owner
--    removals on one team; after the lock wait, the following `not exists` runs with a fresh
--    READ COMMITTED snapshot and sees the other transaction's change. `for no key update`
--    does not block foreign-key inserts that reference the team.
create or replace function private.guard_last_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    return coalesce(new, old);
  end if;

  perform 1 from public.teams t where t.id = old.team_id for no key update;

  if old.role = 'owner'
     and (tg_op = 'DELETE' or new.role <> 'owner' or new.team_id <> old.team_id or new.user_id <> old.user_id)
     and exists (select 1 from public.teams t where t.id = old.team_id)
     and not exists (
       select 1 from public.team_members tm
       where tm.team_id = old.team_id and tm.role = 'owner' and tm.user_id <> old.user_id
     )
  then
    raise exception 'last_owner: a team must keep at least one owner' using errcode = 'P0001';
  end if;

  return coalesce(new, old);
end;
$$;

-- 8. The board activity feed reads the newest entries of one board.
create index activity_log_board_id_created_at_idx on public.activity_log (board_id, created_at desc);
