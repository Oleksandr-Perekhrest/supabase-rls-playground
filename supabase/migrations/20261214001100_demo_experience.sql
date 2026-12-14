-- Plan 3: demo experience. Credential lock, public demo board, seed v2.

-- Demo/ghost credentials can't be changed through GoTrue (updateUser). GoTrue runs as
-- supabase_auth_admin, so we key on current_user, not auth.uid() (which is null inside the
-- auth service connection). Security invoker: current_user must be the real caller.
-- Plan 4's reset restores credentials with SQL (security definer, runs as postgres), which passes.
create function private.lock_demo_credentials()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if current_user = 'supabase_auth_admin'
     and (old.raw_app_meta_data ->> 'kind') in ('demo', 'ghost')
     and (new.email is distinct from old.email
          or new.encrypted_password is distinct from old.encrypted_password
          or new.phone is distinct from old.phone
          or new.email_change is distinct from old.email_change
          or new.phone_change is distinct from old.phone_change)
  then
    raise exception 'demo_guard: demo account credentials are locked' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger lock_demo_credentials
  before update on auth.users
  for each row execute function private.lock_demo_credentials();

-- Demo boards keep their visibility: Public Roadmap stays public, Product Launch private.
-- Sorts after boards_guard_visibility, so a demo member still gets board_visibility: (42501) first.
create function private.demo_guard_board_visibility()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null
     and new.is_public is distinct from old.is_public
     and exists (select 1 from public.teams t where t.id = old.team_id and t.is_demo)
  then
    raise exception 'demo_guard: board visibility is locked in the shared demo' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger boards_lock_demo_visibility
  before update of is_public on public.boards
  for each row execute function private.demo_guard_board_visibility();

-- Seed v2: adds the Public Roadmap board. Body of the 0700 version otherwise unchanged.
create or replace function private.seed_demo_data()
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
  v_planned uuid;
  v_building uuid;
  v_shipped uuid;
  v_dark uuid;
  v_pubcard uuid;
  v_mobile uuid;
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

  -- Public Roadmap: a public board on Acme, readable by logged-out visitors.
  select id into v_team from public.teams where name = 'Acme Demo Team' and is_demo;
  insert into public.boards (team_id, name, is_public) values (v_team, 'Public Roadmap', true) returning id into v_board;
  insert into public.columns (board_id, name, position) values (v_board, 'Planned', 1) returning id into v_planned;
  insert into public.columns (board_id, name, position) values (v_board, 'Building', 2) returning id into v_building;
  insert into public.columns (board_id, name, position) values (v_board, 'Shipped', 3) returning id into v_shipped;
  insert into public.cards (board_id, column_id, title, description, position, assignee_id, created_by) values
    (v_board, v_planned, 'Dark mode', 'Follow the system setting by default.', 1, v_bob, v_alice),
    (v_board, v_planned, 'Calendar view', 'Show cards with due dates on a monthly calendar.', 2, null, v_alice),
    (v_board, v_building, 'Mobile app', 'Read-only first, editing later.', 1, v_dan, v_alice),
    (v_board, v_shipped, 'Public boards', 'Share a read-only link with anyone.', 1, v_alice, v_alice);
  select id into v_dark from public.cards where board_id = v_board and title = 'Dark mode';
  select id into v_mobile from public.cards where board_id = v_board and title = 'Mobile app';
  select id into v_pubcard from public.cards where board_id = v_board and title = 'Public boards';
  insert into public.card_comments (card_id, author_id, body) values
    (v_pubcard, v_alice, 'Anyone with the link can read this board, even without an account.'),
    (v_pubcard, v_bob, 'Logged-out visitors see names and comments, but not attachments or the activity feed.'),
    (v_dark, v_bob, 'Most requested feature this month.'),
    (v_mobile, v_dan, 'First screens are in review.');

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

-- Id of the public demo board (the landing page links to it); null if none is public.
-- security definer: anon can't read teams. The id tie-break covers boards seeded in one transaction.
create function public.demo_public_board_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select b.id
  from public.boards b
  join public.teams t on t.id = b.team_id
  where b.is_public and t.is_demo
  order by b.created_at, b.id
  limit 1
$$;

grant execute on function public.demo_public_board_id() to anon, authenticated;
