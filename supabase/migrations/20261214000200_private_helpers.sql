-- Private schema: helper functions and triggers. Not exposed through the API.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- Signup trigger: creates the profile for every new auth user.
-- SECURITY: kind and demo_key come only from raw_app_meta_data (server-set).
-- raw_user_meta_data is client-controlled and must never decide kind.
create function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Fallback chain covers email signups and OAuth providers (GitHub sets full_name/name/user_name).
  -- Truncated so the profile CHECK constraints can never reject a signup.
  insert into public.profiles (id, display_name, avatar_url, kind, demo_key)
  values (
    new.id,
    left(coalesce(
      nullif(new.raw_user_meta_data->>'display_name', ''),
      nullif(new.raw_user_meta_data->>'full_name', ''),
      nullif(new.raw_user_meta_data->>'name', ''),
      nullif(new.raw_user_meta_data->>'user_name', ''),
      nullif(split_part(new.email, '@', 1), ''),
      'User'), 80),
    left(new.raw_user_meta_data->>'avatar_url', 500),
    coalesce((new.raw_app_meta_data->>'kind')::public.profile_kind, 'regular'),
    new.raw_app_meta_data->>'demo_key'
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- Keeps cards.updated_at current.
create function private.set_updated_at()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger cards_set_updated_at
  before update on public.cards
  for each row execute function private.set_updated_at();

-- Policy helpers. security definer so they can read team_members without recursing into its RLS.
-- The private schema is not API-exposed; authenticated needs usage + execute so policies can call these.
grant usage on schema private to authenticated;

create function private.team_role(p_team_id uuid)
returns public.team_role
language sql
stable
security definer
set search_path = ''
as $$
  select tm.role
  from public.team_members tm
  where tm.team_id = p_team_id and tm.user_id = (select auth.uid());
$$;

create function private.is_team_member(p_team_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.team_members tm
    where tm.team_id = p_team_id and tm.user_id = (select auth.uid())
  );
$$;

-- Ranking: owner > member > viewer (enum order is owner, member, viewer, so smaller = more privileged).
create function private.has_role_at_least(p_team_id uuid, p_min public.team_role)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(private.team_role(p_team_id) <= p_min, false);
$$;

create function private.shares_team_with(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.team_members mine
    join public.team_members theirs on theirs.team_id = mine.team_id
    where mine.user_id = (select auth.uid()) and theirs.user_id = p_user_id
  );
$$;

revoke execute on function private.team_role(uuid) from public, anon;
revoke execute on function private.is_team_member(uuid) from public, anon;
revoke execute on function private.has_role_at_least(uuid, public.team_role) from public, anon;
revoke execute on function private.shares_team_with(uuid) from public, anon;
grant execute on function private.team_role(uuid) to authenticated;
grant execute on function private.is_team_member(uuid) to authenticated;
grant execute on function private.has_role_at_least(uuid, public.team_role) to authenticated;
grant execute on function private.shares_team_with(uuid) to authenticated;

-- Every new team gets its creator as owner.
create function private.add_creator_as_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.team_members (team_id, user_id, role)
  values (new.id, new.created_by, 'owner');
  return new;
end;
$$;

create trigger teams_add_creator_as_owner
  after insert on public.teams
  for each row execute function private.add_creator_as_owner();

-- Last-owner guard: not RLS, a separate rule. Applies to end-user requests only.
-- The team-still-exists check lets cascade deletes from teams pass.
create function private.guard_last_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    return coalesce(new, old);
  end if;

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

create trigger team_members_guard_last_owner
  before update or delete on public.team_members
  for each row execute function private.guard_last_owner();

-- Board helpers. Select policies on boards/columns/cards also serve anon (public boards),
-- so anon needs usage on private plus execute on can_read_board only.
-- Security definer functions run as owner, so nested helper calls need no extra grants.
grant usage on schema private to anon;

create function private.board_team(p_board_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select b.team_id from public.boards b where b.id = p_board_id;
$$;

create function private.can_read_board(p_board_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.boards b
    where b.id = p_board_id
      and (b.is_public or private.is_team_member(b.team_id))
  );
$$;

create function private.board_role_at_least(p_board_id uuid, p_min public.team_role)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(private.has_role_at_least(private.board_team(p_board_id), p_min), false);
$$;

create function private.column_in_board(p_column_id uuid, p_board_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.columns c
    where c.id = p_column_id and c.board_id = p_board_id
  );
$$;

create function private.is_member_of_board_team(p_user_id uuid, p_board_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.boards b
    join public.team_members tm on tm.team_id = b.team_id
    where b.id = p_board_id and tm.user_id = p_user_id
  );
$$;

revoke execute on function private.board_team(uuid) from public, anon;
revoke execute on function private.can_read_board(uuid) from public;
revoke execute on function private.board_role_at_least(uuid, public.team_role) from public, anon;
revoke execute on function private.column_in_board(uuid, uuid) from public, anon;
revoke execute on function private.is_member_of_board_team(uuid, uuid) from public, anon;
grant execute on function private.board_team(uuid) to authenticated;
grant execute on function private.can_read_board(uuid) to anon, authenticated;
grant execute on function private.board_role_at_least(uuid, public.team_role) to authenticated;
grant execute on function private.column_in_board(uuid, uuid) to authenticated;
grant execute on function private.is_member_of_board_team(uuid, uuid) to authenticated;

-- Board visibility guard: only owners may publish/unpublish a board. Not RLS, a separate rule.
-- Applies to end-user requests only.
create function private.guard_board_visibility()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    return new;
  end if;

  if (tg_op = 'INSERT' and new.is_public)
     or (tg_op = 'UPDATE' and new.is_public is distinct from old.is_public)
  then
    if not private.has_role_at_least(new.team_id, 'owner') then
      raise exception 'board_visibility: only team owners can change board visibility'
        using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

create trigger boards_guard_visibility
  before insert or update on public.boards
  for each row execute function private.guard_board_visibility();

-- Comment and public-profile helpers. Called by card_comments and profiles select policies,
-- which serve anon as well, so anon gets execute on these two.
create function private.card_board(p_card_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select c.board_id from public.cards c where c.id = p_card_id;
$$;

-- True if the user is an assignee of a card, or the author of a comment, on any public board.
create function private.is_public_profile(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.cards c
    join public.boards b on b.id = c.board_id
    where b.is_public and c.assignee_id = p_user_id
  ) or exists (
    select 1
    from public.card_comments cc
    join public.cards c on c.id = cc.card_id
    join public.boards b on b.id = c.board_id
    where b.is_public and cc.author_id = p_user_id
  );
$$;

revoke execute on function private.card_board(uuid) from public;
revoke execute on function private.is_public_profile(uuid) from public;
grant execute on function private.card_board(uuid) to anon, authenticated;
grant execute on function private.is_public_profile(uuid) to anon, authenticated;

-- profiles_select now serves anon too and calls shares_team_with directly.
-- For anon auth.uid() is null, so it simply returns false.
grant execute on function private.shares_team_with(uuid) to anon;

-- Storage helpers. try_uuid never raises: storage paths are client-controlled text.
create function private.try_uuid(p text)
returns uuid
language plpgsql
immutable
set search_path = ''
as $$
begin
  return p::uuid;
exception when others then
  return null;
end;
$$;

create function private.card_in_team(p_card_id uuid, p_team_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.cards c
    join public.boards b on b.id = c.board_id
    where c.id = p_card_id and b.team_id = p_team_id
  );
$$;

-- Called by storage.objects policies, which are to authenticated only.
revoke execute on function private.try_uuid(text) from public, anon;
revoke execute on function private.card_in_team(uuid, uuid) from public, anon;
grant execute on function private.try_uuid(text) to authenticated;
grant execute on function private.card_in_team(uuid, uuid) to authenticated;
