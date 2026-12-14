-- Demo support: demo flag, demo guard, seed and reset of the shared demo data.

-- Teams created by demo/ghost users are demo teams.
create function private.set_demo_flag()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.is_demo := exists (
    select 1 from public.profiles p
    where p.id = new.created_by and p.kind in ('demo', 'ghost')
  );
  return new;
end;
$$;

create trigger teams_set_demo_flag
  before insert on public.teams
  for each row execute function private.set_demo_flag();

-- Demo guard: not RLS, a separate rule. Locks team structure (team, boards, membership, invites)
-- of demo teams for end users. Card/column/comment content stays editable.
-- Applies to end-user requests only (auth.uid() is null for service-role, cron and migrations).
create function private.demo_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_team_id uuid;
  v_what text;
begin
  if (select auth.uid()) is null then
    return coalesce(new, old);
  end if;

  if tg_table_name = 'teams' then
    if old.is_demo then
      v_what := 'the team';
    end if;
  else
    -- On UPDATE both the old and the new team count, so rows cannot be moved out of a demo team.
    if tg_table_name = 'boards' then
      v_team_id := old.team_id;
    elsif tg_op = 'UPDATE' then
      v_team_id := old.team_id;
    else
      v_team_id := coalesce(new.team_id, old.team_id);
    end if;
    if exists (
         select 1 from public.teams t
         where t.is_demo
           and (t.id = v_team_id or (tg_op = 'UPDATE' and tg_table_name = 'team_members' and t.id = new.team_id))
       ) then
      v_what := case tg_table_name
        when 'boards' then 'boards'
        when 'team_members' then 'membership'
        else 'invites'
      end;
      -- Let add_creator_as_owner insert the creator as the first owner of a new demo team.
      if tg_table_name = 'team_members' and tg_op = 'INSERT' then
        if new.role = 'owner'
           and not exists (select 1 from public.team_members tm where tm.team_id = new.team_id)
           and new.user_id = (select t.created_by from public.teams t where t.id = new.team_id)
        then
          v_what := null;
        end if;
      end if;
    end if;
  end if;

  if v_what is not null then
    raise exception 'demo_guard: % is locked in the shared demo', v_what using errcode = 'P0001';
  end if;
  return coalesce(new, old);
end;
$$;

create trigger teams_demo_guard
  before delete on public.teams
  for each row execute function private.demo_guard();

create trigger boards_demo_guard
  before delete on public.boards
  for each row execute function private.demo_guard();

create trigger team_members_demo_guard
  before insert or update or delete on public.team_members
  for each row execute function private.demo_guard();

create trigger team_invites_demo_guard
  before insert on public.team_invites
  for each row execute function private.demo_guard();

-- Seed the shared demo teams. Expects the six demo profiles (demo_key alice..olena) to exist.
create function private.seed_demo_data()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_alice uuid;
  v_bob uuid;
  v_victor uuid;
  v_eve uuid;
  v_dan uuid;
  v_olena uuid;
  v_team uuid;
  v_board uuid;
  v_todo uuid;
  v_doing uuid;
  v_done uuid;
  v_card1 uuid;
  v_card2 uuid;
begin
  select id into v_alice from public.profiles where demo_key = 'alice';
  select id into v_bob from public.profiles where demo_key = 'bob';
  select id into v_victor from public.profiles where demo_key = 'victor';
  select id into v_eve from public.profiles where demo_key = 'eve';
  select id into v_dan from public.profiles where demo_key = 'dan';
  select id into v_olena from public.profiles where demo_key = 'olena';
  if v_alice is null or v_bob is null or v_victor is null
     or v_eve is null or v_dan is null or v_olena is null then
    raise exception 'seed_demo_data: demo profiles (alice, bob, victor, eve, dan, olena) must exist';
  end if;

  -- Acme Demo Team (add_creator_as_owner makes alice the owner)
  insert into public.teams (name, created_by, is_demo)
  values ('Acme Demo Team', v_alice, true) returning id into v_team;
  insert into public.team_members (team_id, user_id, role) values
    (v_team, v_bob, 'member'),
    (v_team, v_victor, 'viewer'),
    (v_team, v_dan, 'member'),
    (v_team, v_olena, 'viewer');

  insert into public.boards (team_id, name) values (v_team, 'Product Launch') returning id into v_board;
  insert into public.columns (board_id, name, position) values (v_board, 'To do', 1) returning id into v_todo;
  insert into public.columns (board_id, name, position) values (v_board, 'In progress', 2) returning id into v_doing;
  insert into public.columns (board_id, name, position) values (v_board, 'Done', 3) returning id into v_done;

  insert into public.cards (board_id, column_id, title, description, position, assignee_id, created_by) values
    (v_board, v_todo, 'Write launch announcement', 'Draft the blog post and the newsletter email.', 1, v_bob, v_alice),
    (v_board, v_todo, 'Prepare pricing page copy', 'Final wording for the three plans.', 2, null, v_alice),
    (v_board, v_todo, 'Set up launch-day analytics', 'Track sign-ups and campaign sources.', 3, v_dan, v_alice),
    (v_board, v_doing, 'Design onboarding checklist', 'Three steps: create team, invite, first card.', 1, v_bob, v_alice),
    (v_board, v_doing, 'Record product demo video', 'Two minutes, no voice-over needed.', 2, v_dan, v_alice),
    (v_board, v_done, 'Finalize feature list', 'Agreed with the whole team.', 1, v_alice, v_alice),
    (v_board, v_done, 'Register product domain', 'DNS is already pointing at the landing page.', 2, null, v_alice),
    (v_board, v_done, 'Create brand assets', 'Logo, colors and social banners.', 3, v_bob, v_alice);

  select id into v_card1 from public.cards where board_id = v_board and title = 'Write launch announcement';
  select id into v_card2 from public.cards where board_id = v_board and title = 'Design onboarding checklist';
  insert into public.card_comments (card_id, author_id, body) values
    (v_card1, v_alice, 'Let us aim for a Tuesday morning release.'),
    (v_card2, v_bob, 'First draft is ready for review.');

  -- Eve's Side Project (add_creator_as_owner makes eve the owner)
  insert into public.teams (name, created_by, is_demo)
  values ('Eve''s Side Project', v_eve, true) returning id into v_team;
  insert into public.boards (team_id, name) values (v_team, 'Ideas') returning id into v_board;
  insert into public.columns (board_id, name, position) values (v_board, 'Backlog', 1) returning id into v_todo;
  insert into public.cards (board_id, column_id, title, description, position, created_by) values
    (v_board, v_todo, 'Mobile app prototype', 'Sketch the main screens.', 1, v_eve),
    (v_board, v_todo, 'Newsletter experiment', 'Weekly digest for early users.', 2, v_eve);
end;
$$;

-- Wipe and re-seed the shared demo teams. Callers (cron, service role) have no auth.uid(),
-- so the guards are bypassed.
create function private.reset_demo_data()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.teams where is_demo;
  perform private.seed_demo_data();
end;
$$;

revoke execute on function private.seed_demo_data() from public, anon, authenticated;
revoke execute on function private.reset_demo_data() from public, anon, authenticated;
