-- RPCs that plain table access can't do safely.

-- create_team: the only way end users create teams.
-- Why it exists (Plan 1, Ruling 2): teams_select requires membership, and the creator's owner
-- row is added by an AFTER INSERT trigger, so an end-user `INSERT ... RETURNING` on teams can't
-- see the new row and fails with 42501. This function inserts the team as its owner (postgres)
-- and returns the id. The existing triggers still add the creator as owner and set is_demo.
create function public.create_team(p_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_id uuid;
begin
  -- Defense in depth: anon is already stopped by the missing execute grant (which also raises
  -- 42501), so tests can't tell these two apart.
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  insert into public.teams (name, created_by) values (p_name, v_uid) returning id into v_id;
  return v_id;
end;
$$;

revoke execute on function public.create_team(text) from public, anon, authenticated;
grant execute on function public.create_team(text) to authenticated;
comment on function public.create_team(text) is 'Creates a team owned by the caller and returns its id. Signed-in users only.';

-- accept_invite: validates an invite token and adds the user to the team.
-- Called only by the accept-invite Edge Function with the service role, after it has resolved
-- p_user_id from the caller's JWT. All errors use P0001 with a stable message prefix that the
-- function maps to HTTP statuses.
create function public.accept_invite(p_token text, p_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invite public.team_invites%rowtype;
begin
  -- Lock the invite so two parallel accepts of one token serialize: the second sees used_at.
  select * into v_invite from public.team_invites where token = p_token for update;
  if not found then
    raise exception 'invite_not_found: invite does not exist' using errcode = 'P0001';
  end if;

  if v_invite.used_at is not null then
    raise exception 'invite_used: invite was already used' using errcode = 'P0001';
  end if;
  if v_invite.expires_at <= now() then
    raise exception 'invite_expired: invite has expired' using errcode = 'P0001';
  end if;

  if exists (select 1 from public.team_members tm
             where tm.team_id = v_invite.team_id and tm.user_id = p_user_id) then
    raise exception 'already_member: you are already a member of this team' using errcode = 'P0001';
  end if;

  -- Act as the joiner for the rest of the transaction, so log_activity records the joiner as
  -- the actor and the demo guard applies to the insert as it would for that user.
  -- is_local = true keeps these claims until the END OF THE TRANSACTION, not the end of this
  -- function: later statements in the same transaction still see auth.uid() = the joiner.
  -- Harmless under PostgREST (one RPC call per transaction); tests must clear the claims
  -- before running anything else as postgres.
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_user_id, 'role', 'authenticated')::text, true);

  -- The same user accepting two different invites to one team at once: the second insert hits
  -- the primary key. Report it as already_member instead of a raw 23505 (which would be a 500).
  -- A demo_guard error (invite into a demo team) propagates unchanged; the Edge Function maps
  -- it. That path is defense in depth and currently unreachable: invites can't be created on
  -- demo teams, and teams.is_demo can't change after creation.
  begin
    insert into public.team_members (team_id, user_id, role)
    values (v_invite.team_id, p_user_id, v_invite.role);
  exception when unique_violation then
    raise exception 'already_member: you are already a member of this team' using errcode = 'P0001';
  end;

  update public.team_invites set used_at = now(), used_by = p_user_id where id = v_invite.id;

  return v_invite.team_id;
end;
$$;

revoke execute on function public.accept_invite(text, uuid) from public, anon, authenticated;
grant execute on function public.accept_invite(text, uuid) to service_role;
comment on function public.accept_invite(text, uuid) is 'Validates an invite token (exists, not used, not expired, user not yet a member), adds the user with the invite role and marks the invite used. Service role only: called by the accept-invite Edge Function.';
