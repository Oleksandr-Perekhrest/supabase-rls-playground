# Plan 1 — Database Schema & RLS Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the complete Postgres schema, RLS policies, guards, activity logging, storage policies and demo seed/reset logic for the Team Kanban RLS playground, proven by pgTAP tests running locally and in CI.

**Architecture:** A local Supabase stack (Supabase CLI + Docker) holds SQL migrations in `supabase/migrations/`. All authorization lives in RLS policies that call small `security definer` helpers in a non-exposed `private` schema. Non-RLS rules (demo guard, last-owner protection, board visibility) are separate, clearly named triggers. pgTAP tests in `supabase/tests/database/` impersonate users by setting the `authenticated`/`anon` role and JWT claims.

**Tech Stack:** Supabase CLI (≥ 2.x; 3.6.0 installed), Postgres 17, pgTAP, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-14-team-kanban-rls-playground-design.md` (sections 4, 8.1, 8.2, 8.4–8.6, 8.12 are the ones this plan implements)

**Project roadmap.** The spec covers several subsystems, so it is split into five plans, each producing working, tested software. This is Plan 1. Later plans are written when their turn comes, against the code that exists by then:
1. **Database & RLS** (this plan)
2. Frontend core + Edge Function `accept-invite`: auth, teams, boards, drag-and-drop cards, realtime, attachments, invites
3. Demo experience: `demo-login` function, RLS panel, "Try forbidden actions", per-tab sessions, public board page
4. Ghosts + daily reset: `ghost-tick` and `reset-demo` functions, pg_cron/pg_net schedules, keep-alive workflow
5. AWS (Terraform: S3, CloudFront, Budgets, GitHub OIDC), deploy pipeline, README/RLS explainer

## Global Constraints

- Everything in the repo (code, SQL comments, commit messages, docs) is in **English**.
- The frontend and clients only ever use the **anon** key. No code in this repo outside Edge Functions may use `service_role`.
- Every table in `public` has RLS **enabled**. Default is deny.
- Policies reference the user as `(select auth.uid())`, never bare `auth.uid()`.
- Helper functions live in schema `private` (not exposed by the API) and are `security definer`, `stable` where read-only, with `set search_path = ''` and fully qualified names.
- Every policy gets `comment on policy ... is '<plain-English rule>'`. These comments are the single source for the README's RLS table and the frontend's display-only policy map in later plans.
- Roles enum values are exactly: `owner`, `member`, `viewer`. Profile kinds are exactly: `regular`, `demo`, `ghost`.
- Demo keys are exactly: `alice` (owner), `bob` (member), `victor` (viewer), `eve` (outsider), `dan` (ghost, member), `olena` (ghost, viewer). The demo team is named exactly `Acme Demo Team`. Eve's team is named exactly `Eve's Side Project`.
- Storage bucket `card-attachments`: private, `file_size_limit` = 1048576 bytes, allowed MIME types: `image/png`, `image/jpeg`, `image/gif`, `image/webp`, `application/pdf`, `text/plain`. Object path = `{team_id}/{card_id}/{filename}`.
- Error contract (later plans' UI relies on it):
  - RLS rejection → SQLSTATE `42501` (Postgres default).
  - Board visibility guard → SQLSTATE `42501`, message starts with `board_visibility:`.
  - Last-owner guard → SQLSTATE `P0001`, message starts with `last_owner:`.
  - Demo guard → SQLSTATE `P0001`, message starts with `demo_guard:`.
- Guards apply only when `(select auth.uid()) is not null`, i.e. to end-user requests. Service-role, pg_cron and migration contexts bypass them.
- Demo account **passwords never appear in migrations** or any committed file except `supabase/seed.sql`, which runs only on the local dev stack and uses the dev-only password `local-dev-password`.

## Review Focus

1. **Cross-tenant moves.** A member of Team A updates a card's `column_id`/`board_id` to a column or board of Team B (even one where they are owner). Expected: denied. `board_id` and `team_id` are immutable (column privileges), and the card's column must belong to its board. Tested in Task 4.
2. **Assigning strangers.** A member sets `assignee_id` to a user who is not in the team. Expected: denied, since it would otherwise leak profile visibility. Tested in Task 4.
3. **Malformed storage paths.** An upload to `not-a-uuid/x/file.png` or a path with too few segments. Expected: a clean RLS denial, not a cast error (500). Tested in Task 6.
4. **Last owner and cascades.** The only owner leaves or is demoted, which is blocked. Deleting the whole team must still cascade fine. Tested in Task 3.
5. **Self-elevation via signup metadata.** A user signs up with `user_metadata` `{"kind":"demo"}`, or updates their own `profiles.kind`. Expected: still `regular`, and the update is rejected. Only `app_metadata` (server-set) decides kind. Tested in Task 2.

---

## File Structure

```
supabase/
  config.toml                                  (generated by `supabase init`, edited in Task 1)
  seed.sql                                     local-dev demo auth users + call to private.seed_demo_data()
  migrations/
    20261214000100_core_schema.sql             enums, tables, indexes, RLS enabled, column grants
    20261214000200_private_helpers.sql         private schema, helper functions, signup + team-owner triggers
    20261214000300_team_policies.sql           teams, team_members, team_invites, profiles policies + last-owner guard
    20261214000400_board_policies.sql          boards, columns, cards, card_comments policies + visibility guard
    20261214000500_storage.sql                 bucket + storage.objects policies
    20261214000600_activity_log.sql            logging triggers + log_denied_attempt RPC
    20261214000700_demo.sql                    demo flag trigger, demo guard, seed_demo_data, reset_demo_data
  tests/database/
    000-test-helpers.sql                       tests schema: user creation, impersonation, Acme fixture
    001-rls-enabled.test.sql
    010-profiles.test.sql
    020-teams-membership.test.sql
    030-boards-cards.test.sql
    040-comments.test.sql
    050-public-boards.test.sql
    060-storage.test.sql
    070-activity-log.test.sql
    080-demo.test.sql
.github/workflows/db-tests.yml
```

---

### Task 1: Local Supabase stack and test harness

**Files:**
- Create: `supabase/config.toml` (via `supabase init`), `supabase/tests/database/000-test-helpers.sql`, `supabase/tests/database/001-rls-enabled.test.sql`, `.gitignore`

**Interfaces:**
- Produces (schema `tests`, created by `000-test-helpers.sql`, which **commits**, not rolls back, so later test files can use it):
  - `tests.create_user(p_key text, p_kind text default 'regular') returns uuid`: inserts into `auth.users` with email `{p_key}@test.local` and `raw_app_meta_data = {"kind": p_kind, "demo_key": p_key when kind <> 'regular'}`.
  - `tests.get_user_id(p_key text) returns uuid`
  - `tests.authenticate_as(p_key text) returns void`: `set local role authenticated` + `set local request.jwt.claims` to `{"sub": <id>, "role": "authenticated"}`.
  - `tests.authenticate_as_anon() returns void`
  - `tests.clear_authentication() returns void`: resets the role to `postgres` and clears claims.
  - `tests.make_acme() returns void`: (defined in Task 4 once the tables exist) creates users alice/bob/victor/eve, team `Acme` with alice=owner, bob=member, victor=viewer, Eve's own team, one board `Acme Board` (private) with one column `To do` and one card `Acme card` created by bob, and one board `Eve Board`.
  - `tests.id_of(p_table text, p_name text) returns uuid`: looks up by `name` (or `title` for cards). Also defined in Task 4.

- [ ] **Step 1: Install tooling**
  Run: `brew install supabase/tap/supabase` and ensure Docker Desktop is running.
  Run: `supabase --version` → prints 2.x or newer (3.6.0 is installed). Run: `docker info --format '{{.ServerVersion}}'` → prints a version (no error).

- [ ] **Step 2: Init and start**
  Run: `supabase init` (answer "no" to IDE settings), then `supabase start`.
  Expected: prints API URL `http://127.0.0.1:54321` and keys.
  Add to `.gitignore`: `.idea/`, `supabase/.temp/`, `supabase/.branches/`, `.env*`, `.superpowers/`.

- [ ] **Step 3: Write the failing RLS-enabled test** `001-rls-enabled.test.sql`

```sql
begin;
select plan(1);
select is_empty(
  $$ select tablename from pg_tables
     where schemaname = 'public' and rowsecurity = false $$,
  'every public table has RLS enabled'
);
select * from finish();
rollback;
```
  Also write `000-test-helpers.sql` with the four auth helpers above (no `make_acme` yet). Wrap it in `begin; create extension if not exists pgtap; ...; select plan(1); select pass('test helpers installed'); select * from finish(); commit;`.

- [ ] **Step 4: Run tests**
  Run: `supabase test db`
  Expected: PASS. There are no public tables yet, so it passes trivially. This step proves the harness works. Task 2 makes the test meaningful.

- [ ] **Step 5: Commit**
  `git add .gitignore supabase/ && git commit -m "chore: init local Supabase stack and pgTAP harness"`

---

### Task 2: Core schema, profiles and signup trigger

**Files:**
- Create: `supabase/migrations/20261214000100_core_schema.sql`, `supabase/migrations/20261214000200_private_helpers.sql`, `supabase/tests/database/010-profiles.test.sql`

**Interfaces:**
- Produces (tables, all with `id uuid primary key default gen_random_uuid()` unless noted, `created_at timestamptz not null default now()`):
  - enums `public.team_role ('owner','member','viewer')`, `public.profile_kind ('regular','demo','ghost')`
  - `profiles(id uuid pk references auth.users on delete cascade, display_name text not null, avatar_url text, kind profile_kind not null default 'regular', demo_key text unique)`
  - `teams(name text not null check (length(name) between 1 and 80), created_by uuid not null default auth.uid() references profiles, is_demo boolean not null default false)`
  - `team_members(team_id uuid references teams on delete cascade, user_id uuid references profiles on delete cascade, role team_role not null, primary key (team_id, user_id))`
  - `team_invites(team_id uuid references teams on delete cascade, role team_role not null check (role <> 'owner'), token text not null unique default encode(gen_random_bytes(24),'hex'), created_by uuid not null default auth.uid() references profiles, expires_at timestamptz not null default now() + interval '7 days', used_at timestamptz, used_by uuid references profiles)`
  - `boards(team_id uuid not null references teams on delete cascade, name text not null, is_public boolean not null default false)`
  - `columns(board_id uuid not null references boards on delete cascade, name text not null, position double precision not null)`
  - `cards(board_id uuid not null references boards on delete cascade, column_id uuid not null references columns on delete cascade, title text not null check (length(title) between 1 and 200), description text not null default '', position double precision not null, assignee_id uuid references profiles on delete set null, created_by uuid not null default auth.uid() references profiles, updated_at timestamptz not null default now())`
  - `card_comments(card_id uuid not null references cards on delete cascade, author_id uuid not null default auth.uid() references profiles, body text not null check (length(body) between 1 and 2000))`
  - `activity_log(team_id uuid not null references teams on delete cascade, board_id uuid references boards on delete cascade, actor_id uuid references profiles on delete set null, action text not null, details jsonb not null default '{}', succeeded boolean not null)`
  - Indexes on every foreign key column.
  - `alter table ... enable row level security` on all nine tables.
  - **Column privileges** (taught in README): `revoke update on public.profiles from anon, authenticated; grant update (display_name, avatar_url) on public.profiles to authenticated;` `revoke insert, update on public.teams from anon, authenticated; grant insert (name), update (name) on public.teams to authenticated;`
  - `private.handle_new_user()` trigger, `after insert on auth.users`: inserts a profile with `display_name = coalesce(raw_user_meta_data->>'display_name', split_part(email,'@',1))`, `kind = coalesce((raw_app_meta_data->>'kind')::profile_kind, 'regular')`, `demo_key = raw_app_meta_data->>'demo_key'`. **Never** reads `kind` from `raw_user_meta_data`.
  - `private.set_updated_at()` trigger on `cards`.

- [ ] **Step 1: Write failing tests** `010-profiles.test.sql` (policies for profiles come in Task 3. Here, test the trigger and column privileges as postgres plus a self-update)

```sql
begin;
select plan(5);
select tests.create_user('carol');
select is((select kind::text from profiles where id = tests.get_user_id('carol')), 'regular', 'new user gets regular profile');
-- user_metadata cannot elevate kind
insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data)
  values (gen_random_uuid(), 'sneaky@test.local', '{"kind":"demo"}', '{}');
select is((select kind::text from profiles p join auth.users u on u.id = p.id where u.email = 'sneaky@test.local'), 'regular', 'user_metadata kind is ignored');
select tests.create_user('dan', 'ghost');
select is((select demo_key from profiles where id = tests.get_user_id('dan')), 'dan', 'app_metadata demo_key is stored');
select tests.authenticate_as('carol');
select throws_ok($$ update profiles set kind = 'demo' where id = (select auth.uid()) $$, '42501', null, 'cannot update own kind (column privilege)');
select lives_ok($$ update profiles set display_name = 'Carol' where id = (select auth.uid()) $$, 'can update own display_name');
select * from finish();
rollback;
```

- [ ] **Step 2: Run, expect FAIL** — `supabase test db` → FAIL, `relation "profiles" does not exist`.
- [ ] **Step 3: Write both migrations** as specified in Interfaces. Run `supabase db reset` to apply.
- [ ] **Step 4: Run tests** — `supabase test db` → all PASS (including 001, which now checks nine real tables). The self-update test passes because Task 3 has not added a profiles `update` policy yet, so the update matches 0 rows without error. That is acceptable here. Task 3 tests the real effect.
- [ ] **Step 5: Commit** — `git commit -m "feat(db): core schema, profiles and signup trigger"`

---

### Task 3: Teams, membership, invites, profiles policies and the last-owner guard

**Files:**
- Modify: `supabase/migrations/20261214000200_private_helpers.sql` (add helpers)
- Create: `supabase/migrations/20261214000300_team_policies.sql`, `supabase/tests/database/020-teams-membership.test.sql`
- Modify: `supabase/tests/database/010-profiles.test.sql` (add visibility tests)

**Interfaces:**
- Produces (all in `private`, `security definer stable`, `set search_path = ''`):
  - `private.team_role(p_team_id uuid) returns public.team_role`: the caller's role or null.
  - `private.is_team_member(p_team_id uuid) returns boolean`
  - `private.has_role_at_least(p_team_id uuid, p_min public.team_role) returns boolean`. Ranking: owner > member > viewer.
  - `private.shares_team_with(p_user_id uuid) returns boolean`
  - Trigger `private.add_creator_as_owner()` (`after insert on teams`): inserts `(new.id, new.created_by, 'owner')` into `team_members`.
  - Trigger `private.guard_last_owner()` (`before update or delete on team_members`): if the row being removed or demoted is the team's last `owner` **and** the team row still exists (so cascade deletes from `teams` pass), raise `'last_owner: a team must keep at least one owner'` with errcode `P0001`. Applies only when `(select auth.uid()) is not null`.
- Policies (each with `comment on policy`):
  - teams: select `is_team_member(id)`. Insert `with check (created_by = (select auth.uid()))`. Update and delete: `has_role_at_least(id,'owner')`.
  - team_members: select `is_team_member(team_id)`. Insert and update: owner. Delete: owner **or** `user_id = (select auth.uid())`.
  - team_invites: select, insert and delete: owner (insert also checks `created_by = (select auth.uid())`). No update policy.
  - profiles: select `id = (select auth.uid()) or private.shares_team_with(id)` (extended for public boards in Task 5). Update `using (id = (select auth.uid())) with check (id = (select auth.uid()))`.

- [ ] **Step 1: Write failing tests** `020-teams-membership.test.sql`. Required assertions (use `tests.create_user` for alice, bob, victor, eve, then create team `Acme` as alice and add members as alice):
  - alice inserting team `Acme` → `lives_ok`. Afterwards alice is `owner` in `team_members`.
  - inserting a team with `created_by` = someone else → `throws_ok '42501'`.
  - eve: `select count(*) from teams where name='Acme'` → `0`. eve: `select count(*) from team_members where team_id = acme` → `0`.
  - bob (member): `insert into team_members` (adding eve) → `throws_ok '42501'`. bob `update teams set name='X'` → 0 rows (`is((with u as (update ... returning 1) select count(*) from u), 0::bigint)`).
  - alice adds bob as member and victor as viewer → `lives_ok`.
  - victor deletes his own membership → `lives_ok`. Afterwards victor sees 0 Acme rows.
  - alice (only owner) deletes her own membership → `throws_ok 'P0001'`, message matching `last_owner:%`. alice demotes herself to member → same.
  - alice `delete from teams where id = acme` → `lives_ok` (cascade through guard OK).
  - invites: bob select → 0 rows. alice insert invite role `member` → lives. Insert invite role `owner` → `throws_ok '23514'`.
  - Review Focus #4 is covered by the last-owner and cascade assertions above.
  Add to `010-profiles.test.sql`: eve cannot see bob's profile (0 rows) until both share a team. bob sees alice after joining. Carol's `display_name` update now changes 1 row.

- [ ] **Step 2: Run, expect FAIL** — `supabase test db` → FAILs, for example eve sees Acme or the trigger is missing.
- [ ] **Step 3: Implement** helpers, triggers and policies as specified.
- [ ] **Step 4: Run** — `supabase db reset && supabase test db` → all PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat(db): team membership RLS, invites and last-owner guard"`

---

### Task 4: Boards, columns, cards policies, visibility guard and the Acme fixture

**Files:**
- Modify: `supabase/migrations/20261214000200_private_helpers.sql`, `supabase/tests/database/000-test-helpers.sql` (add `tests.make_acme`, `tests.id_of`)
- Create: `supabase/migrations/20261214000400_board_policies.sql`, `supabase/tests/database/030-boards-cards.test.sql`

**Interfaces:**
- Produces:
  - `private.board_team(p_board_id uuid) returns uuid`
  - `private.can_read_board(p_board_id uuid) returns boolean`: member of the board's team, **or** the board `is_public`.
  - `private.board_role_at_least(p_board_id uuid, p_min public.team_role) returns boolean`
  - `private.column_in_board(p_column_id uuid, p_board_id uuid) returns boolean`
  - `private.is_member_of_board_team(p_user_id uuid, p_board_id uuid) returns boolean` (for the assignee check)
  - Trigger `private.guard_board_visibility()` (`before insert or update on boards`): if `new.is_public` is true on insert, or changed on update, and the caller is not owner, raise `'board_visibility: only team owners can change board visibility'` with errcode `42501`.
  - `tests.make_acme()` and `tests.id_of()` as described in Task 1.
  - **Column privileges** making parent keys immutable, so cards can't be moved across boards/teams and boards can't change team. Add these to `20261214000400_board_policies.sql`:
    `revoke update on public.boards, public.columns, public.cards, public.card_comments from anon, authenticated;`
    `grant update (name, is_public) on public.boards to authenticated;`
    `grant update (name, position) on public.columns to authenticated;`
    `grant update (column_id, title, description, position, assignee_id) on public.cards to authenticated;`
    `grant update (body) on public.card_comments to authenticated;`
- Policies (`to authenticated` unless stated; each commented):
  - boards: select `to anon, authenticated using (private.can_read_board(id))`. Insert and update: `has_role_at_least(team_id,'member')` (update `with check` repeats it, so a board can't be moved to a team where the user isn't member+). Delete: owner.
  - columns: select `to anon, authenticated using (private.can_read_board(board_id))`. Insert and update: `board_role_at_least(board_id,'member')` in both `using` and `with check`. Delete: owner.
  - cards: select `to anon, authenticated using (private.can_read_board(board_id))`. Insert and update `with check`: `board_role_at_least(board_id,'member') and private.column_in_board(column_id, board_id) and (assignee_id is null or private.is_member_of_board_team(assignee_id, board_id))`. Update `using`: `board_role_at_least(board_id,'member')`. Delete: owner, or member with `created_by = (select auth.uid())`.

- [ ] **Step 1: Write failing tests** `030-boards-cards.test.sql` (start with `select tests.make_acme();` as postgres). Required assertions:
  - victor (viewer) sees `Acme card` → count 1. eve sees it → count 0. eve sees `Acme Board` → 0.
  - victor `update cards set title='x'` → 0 rows affected (silent filter). victor `insert into cards` → `throws_ok '42501'`.
  - bob updates title → 1 row. bob deletes his own card → 1 row. bob deletes a card alice created → 0 rows. alice deletes any card → 1 row.
  - **Review Focus #1:** create a second team `Bob Team` owned by bob with board `Bob Board` and column `Bob col`. bob `update cards set column_id = <Bob col>` on `Acme card` → `throws_ok '42501'` (column not in the card's board). bob `update cards set board_id = <Bob Board>` → `throws_ok '42501'` (column privilege: `board_id` is immutable). eve `insert into cards` with `board_id = <Acme Board>` → `throws_ok '42501'`.
  - **Review Focus #2:** bob sets `assignee_id = eve` → `throws_ok '42501'`. bob sets `assignee_id = victor` → 1 row.
  - bob `update boards set is_public = true` → `throws_ok '42501'`, message `board_visibility:%`. alice does the same → lives.
  - bob `update boards set team_id = <Eve's team id>` → `throws_ok '42501'` (column privilege).
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement** helpers, guard, policies and fixture.
- [ ] **Step 4: Run** — `supabase db reset && supabase test db` → all PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat(db): board, column and card RLS with visibility guard"`

---

### Task 5: Comments and public boards (anon role)

**Files:**
- Modify: `supabase/migrations/20261214000400_board_policies.sql`, `supabase/migrations/20261214000300_team_policies.sql` (profiles select extension), `supabase/migrations/20261214000200_private_helpers.sql`
- Create: `supabase/tests/database/040-comments.test.sql`, `supabase/tests/database/050-public-boards.test.sql`

**Interfaces:**
- Produces:
  - `private.card_board(p_card_id uuid) returns uuid`
  - `private.is_public_profile(p_user_id uuid) returns boolean`: true if the user is an assignee of a card or the author of a comment on any `is_public` board.
  - card_comments policies: select `to anon, authenticated using (private.can_read_board(private.card_board(card_id)))`. Insert `with check (author_id = (select auth.uid()) and board_role_at_least(card_board(card_id),'member'))`. Update `using/with check (author_id = (select auth.uid()) and board_role_at_least(card_board(card_id),'member'))`. Delete: author **or** owner.
  - profiles select policy becomes `to anon, authenticated using (id = (select auth.uid()) or private.shares_team_with(id) or private.is_public_profile(id))`.

- [ ] **Step 1: Write failing tests.**
  `040-comments.test.sql`:
  - bob comments → lives. victor comments → `throws_ok '42501'`. eve reads comments → 0.
  - bob edits his comment → 1 row. alice edits bob's comment → 0 rows. alice deletes bob's comment → 1 row.
  - bob comments with `author_id = alice` → `throws_ok '42501'`.
  `050-public-boards.test.sql`:
  - as anon with board private: boards, columns, cards and comments counts → 0.
  - alice sets `is_public = true`. As anon: board 1, column 1, card 1, comments visible. Profile of the card assignee (set bob as assignee before) is visible → 1. Profile of victor (not on the board) → 0.
  - as anon: `insert into cards` → `throws_ok '42501'`. `update cards` → 0 rows. `select from team_members` → 0. `select from activity_log` → 0.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — all PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat(db): comment RLS and public boards for anon"`

---

### Task 6: Storage bucket and attachment policies

**Files:**
- Create: `supabase/migrations/20261214000500_storage.sql`, `supabase/tests/database/060-storage.test.sql`
- Modify: `supabase/migrations/20261214000200_private_helpers.sql`

**Interfaces:**
- Produces:
  - Bucket insert into `storage.buckets` (id/name `card-attachments`, `public = false`, size limit and MIME types per Global Constraints).
  - `private.try_uuid(p text) returns uuid`: `immutable`. Returns null on an invalid UUID instead of raising.
  - `private.card_in_team(p_card_id uuid, p_team_id uuid) returns boolean`
  - Policies on `storage.objects` (`bucket_id = 'card-attachments'` in every one, `to authenticated`). Path parts come from `storage.foldername(name)`: `[1]` = team, `[2]` = card.
    - select: `private.is_team_member(private.try_uuid((storage.foldername(name))[1]))`
    - insert: `has_role_at_least(team,'member') and private.card_in_team(private.try_uuid(...[2]), team)`
    - delete: owner of team, **or** `owner_id = (select auth.uid())::text`
    - no update policy (replace = delete + insert).

- [ ] **Step 1: Write failing tests** `060-storage.test.sql`. Insert directly into `storage.objects (bucket_id, name, owner_id)` while impersonating:
  - bob inserts `{acme}/{acme_card}/a.png` → lives. victor inserts the same path variant → `throws_ok '42501'`. eve inserts → `throws_ok '42501'`.
  - eve selects Acme objects → 0. victor selects → 1.
  - **Review Focus #3:** bob inserts `not-a-uuid/x/a.png` → `throws_ok '42501'` (not `22P02`). bob inserts `{acme}/a.png` (missing card segment) → `throws_ok '42501'`. bob inserts `{acme}/{eve_card}/a.png` → `throws_ok '42501'`.
  - victor deletes bob's object → 0 rows. bob deletes his own → 1 row.
  - Note: Supabase blocks *direct deletes* from `storage.objects` in hosted projects through a trigger. If `delete` raises in the local stack, assert via `select` policy evaluation instead (`set local role` + `delete ... returning`), and record the finding in the task report. Real deletes go through the Storage API in later plans.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — all PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat(db): card-attachments bucket with team-scoped storage RLS"`

---

### Task 7: Activity log triggers and `log_denied_attempt`

**Files:**
- Create: `supabase/migrations/20261214000600_activity_log.sql`, `supabase/tests/database/070-activity-log.test.sql`

**Interfaces:**
- Produces:
  - `security definer` trigger function `private.log_activity()`, attached `after insert or update or delete` on `cards`, `columns`, `card_comments`, `team_members`. It writes `activity_log` with `succeeded = true`, `actor_id = (select auth.uid())` (null for system contexts), `team_id`/`board_id` resolved from the row, `action` = `'<table>.<insert|update|delete>'`, and `details` = `jsonb_build_object('id', row id, 'title'/'name'/'body' snippet ≤ 80 chars)`. For card updates where `column_id` changed, use `action = 'cards.move'` and add `from_column`/`to_column` to `details`. **Skips logging when the parent team is being deleted** (team row no longer exists).
  - `public.log_denied_attempt(p_board_id uuid, p_action text, p_details jsonb default '{}') returns uuid`: `security definer`. Raises `42501` unless the caller is a member (any role) of the board's team. Inserts with `actor_id = auth.uid()` and `succeeded = false`. `p_action` limited to 64 chars (`22001` otherwise). `grant execute ... to authenticated; revoke ... from anon, public`.
  - activity_log policies: select `is_team_member(team_id)`. **No insert, update or delete policies.**

- [ ] **Step 1: Write failing tests** `070-activity-log.test.sql` (after `tests.make_acme()`, truncate `activity_log` as postgres so the fixture's own entries don't interfere):
  - bob updates card title → 1 log row with `action = 'cards.update'`, `actor_id = bob`, `succeeded`.
  - bob moves card to a second Acme column → `action = 'cards.move'`.
  - victor `insert into activity_log` → `throws_ok '42501'`. bob `update activity_log` → 0 rows.
  - victor `select log_denied_attempt(<acme board>, 'cards.move', '{}')` → lives. The row has `actor_id = victor`, `succeeded = false`.
  - eve `select log_denied_attempt(<acme board>, ...)` → `throws_ok '42501'`.
  - eve selects Acme activity → 0. victor selects → ≥ 1.
  - alice deletes Acme team → lives (no FK errors from logging during cascade).
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — all PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat(db): tamper-proof activity log and denied-attempt RPC"`

---

### Task 8: Demo flag, demo guard, seed and reset

**Files:**
- Create: `supabase/migrations/20261214000700_demo.sql`, `supabase/tests/database/080-demo.test.sql`, `supabase/seed.sql`

**Interfaces:**
- Produces:
  - Trigger `private.set_demo_flag()` (`before insert on teams`): `new.is_demo := exists (select 1 from public.profiles where id = new.created_by and kind in ('demo','ghost'))`.
  - Trigger `private.demo_guard()`, applying only when `(select auth.uid()) is not null`, attached:
    - `before delete on teams` where `old.is_demo`
    - `before delete on boards` where the board's team `is_demo`
    - `before insert or update or delete on team_members` where the team `is_demo`
    - `before insert on team_invites` where the team `is_demo`
    - It raises `'demo_guard: <what> is locked in the shared demo'` with errcode `P0001`.
  - `private.seed_demo_data() returns void`: requires profiles with `demo_key` in (alice, bob, victor, eve, dan, olena) to exist (raises if missing). It creates `Acme Demo Team` (created_by alice, `is_demo = true`) with members alice=owner, bob=member, victor=viewer, dan=member, olena=viewer. It creates board `Product Launch` with columns `To do`(1), `In progress`(2), `Done`(3) and 6–9 realistic cards spread across them (exact copy left to the builder, in English, with some assigned to bob/dan). It creates `Eve's Side Project` (owner eve, `is_demo = true`) with one board `Ideas` and 2 cards. Plus one comment on two Acme cards.
  - `private.reset_demo_data() returns void`: deletes all `teams where is_demo`, then calls `seed_demo_data()`. Runs with `set local` context and no `auth.uid()`, so guards are bypassed. `revoke execute on both functions from public, anon, authenticated` (they're in `private`, which is not API-exposed anyway).
  - `supabase/seed.sql` (local dev only): creates six auth users via `insert into auth.users` with `crypt('local-dev-password', gen_salt('bf'))`, `email_confirmed_at = now()`, and `raw_app_meta_data` `{"kind":"demo"|"ghost","demo_key":...}`, plus matching `auth.identities` rows (required for password login). Then `select private.seed_demo_data();`.

- [ ] **Step 1: Write failing tests** `080-demo.test.sql` (create the six users with `tests.create_user(key, 'demo'|'ghost')`, then `select private.seed_demo_data();` as postgres):
  - `Acme Demo Team` exists with `is_demo` and 5 members. `Product Launch` has 3 columns and ≥ 6 cards.
  - alice `delete from teams where name='Acme Demo Team'` → `throws_ok 'P0001'`, `demo_guard:%`. Same for alice deleting `Product Launch`, alice demoting bob, alice inserting an invite, and victor leaving the team.
  - bob updates and moves cards → lives. alice deletes a card → 1 row (content is free).
  - alice creates a new team `Alice Scratch` → `is_demo = true`. A regular user `carol` creates a team → `is_demo = false`.
  - carol, owner of her team, deletes it → lives (guard doesn't touch regular teams).
  - as postgres: `select private.reset_demo_data()` → lives. Afterwards `Alice Scratch` is gone, `Acme Demo Team` is back with ≥ 6 cards, and carol's data is untouched (insert a carol team before reset, assert it survives).
  - authenticated alice `select private.reset_demo_data()` → `throws_ok '42501'`.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement** migration and `seed.sql`.
- [ ] **Step 4: Run** — `supabase db reset` (seed must apply without error) `&& supabase test db` → all PASS. Then verify password login works locally:
  `curl -s -X POST 'http://127.0.0.1:54321/auth/v1/token?grant_type=password' -H "apikey: <local anon key from supabase status>" -H 'Content-Type: application/json' -d '{"email":"alice@demo.local","password":"local-dev-password"}' | grep -o access_token` → prints `access_token`. (seed.sql uses emails `{key}@demo.local`.)
- [ ] **Step 5: Commit** — `git commit -m "feat(db): demo guard, demo flag, seed and reset"`

---

### Task 9: CI for RLS tests

**Files:**
- Create: `.github/workflows/db-tests.yml`

**Interfaces:**
- Produces: a workflow `DB tests` on `push` and `pull_request`. Steps: checkout, `supabase/setup-cli@v1` (version `latest`), `supabase db start`, `supabase test db`.

- [ ] **Step 1: Write the workflow.**
- [ ] **Step 2: Validate locally** — `supabase db reset && supabase test db` → PASS (same commands CI runs). Optionally `actionlint` if installed.
- [ ] **Step 3: Commit** — `git commit -m "ci: run pgTAP RLS tests on every push"`. Pushing to GitHub and confirming the green run happens when the owner pushes. **Do not push without asking.**
