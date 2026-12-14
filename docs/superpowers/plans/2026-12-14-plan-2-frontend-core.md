# Plan 2 — Frontend Core + `accept-invite` Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship a working React SPA (auth, teams, boards, drag-and-drop cards, card details with comments and attachments, invites, realtime and an activity feed) on top of the Plan 1 database, plus the `accept-invite` Edge Function, all running against the local Supabase stack and tested in CI.

**Architecture:** A Vite + React + TypeScript SPA in `web/` talks to Supabase only through `@supabase/supabase-js` with the anon key; every authorization decision stays in Postgres (Plan 1). Two new SQL functions cover what plain table access can't do safely: `public.create_team` (Ruling 2 of Plan 1) and `public.accept_invite` (callable only by the service role, used by the `accept-invite` Edge Function). Tests come in four layers: pgTAP for SQL, Vitest unit tests for pure frontend logic, Vitest integration tests (Node, real local stack) for the Edge Function and Realtime isolation, and Playwright E2E for the UI flows.

**Tech Stack:** Supabase CLI 3.6.0 (Postgres 17, pgTAP, Realtime, Storage, Edge Runtime/Deno 2), Node 24 + npm, React (current major), Vite, TypeScript (strict), React Router (declarative `BrowserRouter`), TanStack Query v5, dnd-kit (`@dnd-kit/core` + `@dnd-kit/sortable`), Tailwind CSS v4 (`@tailwindcss/vite`), ESLint (flat config, typescript-eslint, react-hooks), Vitest, Playwright (Chromium only), GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-14-team-kanban-rls-playground-design.md` (sections 4, 7.2, 8.2, 8.3, 8.7, 8.8, 8.11, 8.12 are the ones this plan implements).

**Inputs from Plan 1:** the migrations in `supabase/migrations/`, the pgTAP helpers in `supabase/tests/database/000-test-helpers.sql` (`tests.create_user`, `tests.authenticate_as`, `tests.authenticate_as_anon`, `tests.clear_authentication`, `tests.make_acme`, `tests.id_of`), and the deferred items in `.superpowers/sdd/2026-12-14-plan-1-database-and-rls/progress.md` and PR #1. The table at the end of this plan says where every deferred item goes.

**Project roadmap** (unchanged from Plan 1): 1 Database & RLS (done) · **2 Frontend core + `accept-invite` (this plan)** · 3 Demo experience · 4 Ghosts + daily reset · 5 AWS, deploy, README.

## Global Constraints

- Everything in the repo (code, comments, UI copy, commit messages, docs) is in **English**.
- `web/src` uses only the **anon** key (`VITE_SUPABASE_ANON_KEY`). The service role key may appear only in `supabase/functions/**` (read from the runtime env) and in `web/tests/integration/**` (test setup only, read from `process.env`). CI fails if `web/src` mentions `SERVICE_ROLE` (Task 3).
- The frontend holds **no security logic**. Hiding buttons by role is UX only. `web/src/lib/permissions.ts` starts with a comment saying so.
- Every client write that targets rows (`insert`, `update`, `delete`) chains `.select(...)` and passes its result through `expectRows` from `web/src/lib/rls.ts`, so "0 rows affected" is reported as *filtered by RLS*, never as success. Plan 3's RLS panel depends on this.
- `profiles` is always selected with explicit columns `id, display_name, avatar_url` (anon has column grants only; `select('*')` fails for anon).
- Teams are created only via `rpc('create_team', { p_name })`. The client never inserts into `teams` directly (end-user `INSERT ... RETURNING` on `teams` fails by design). Boards hit the same trap under Plan 1's `boards_select`; Task 1 fixes the policy so `insert ... select` on `boards` works. Any new select policy must read the row's own columns, not look the row up by id, or `.select()` after insert breaks.
- Code never looks up a team by its name (demo teams can be renamed).
- Storage has no update policy: never use `upsert: true` or `move`. Replacing a file = delete + upload. Object path = `{team_id}/{card_id}/{Date.now()}-{sanitizedFileName}`, uuids lowercase as returned by Postgres.
- Error contract (Plan 1, unchanged): RLS rejection → `42501`; board visibility guard → `42501`, message starts `board_visibility:`; last-owner guard → `P0001`, `last_owner:`; demo guard → `P0001`, `demo_guard:`. New in this plan: `accept_invite` raises `P0001` with messages starting `invite_not_found:`, `invite_expired:`, `invite_used:`, `already_member:` (and lets `demo_guard:` through unchanged).
- Migrations merged in Plan 1 are **never edited**. New migrations continue the existing numbering: `20261214000800`, `20261214000900`, `20261214001000`.
- Local URLs: app `http://127.0.0.1:3000` (matches `auth.site_url` in `supabase/config.jsonc`; Vite `server.port = 3000`, `strictPort: true`, `host: '127.0.0.1'`), Supabase API `http://127.0.0.1:54321`.
- Tooling versions: Node 24 (`web/.nvmrc` = `24`), Supabase CLI pinned to `3.6.0` in CI. npm dependencies are pinned by `web/package-lock.json`.
- Only free-tier services. No new paid service of any kind.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Invite link reused or raced.** Two users accept the same token simultaneously, one user accepts two invites to the same team at once, or a used/expired link is opened again. Expected: exactly one membership, and the other gets a clear "already used" / "expired" message, never a 500 and never a second membership. Tested in Task 2 (pgTAP) and Task 4 (parallel integration test).
2. **Open redirect through `?next=`.** A logged-out user opens `/invite/{token}`, gets sent to `/login?next=...`, and returns to the invite after login. An attacker-crafted `next=https://evil.example` or `next=//evil.example` must land on `/teams` instead. Tested in Task 5 (`safeNext` unit test).
3. **Role changes mid-session.** An owner demotes a member to viewer while the member's tab is open. The member's next edit affects 0 rows, and the UI must say "filtered by RLS" instead of showing it as saved. Tested in Task 3 (`expectRows` unit test) and Task 9 (E2E).
4. **Hostile attachment file names.** Names with spaces, slashes, `..`, unicode or 300 characters, or files over 1 MB or of a disallowed type. Expected: the path stays exactly `{team}/{card}/{name}` with a sanitized name, and oversize/wrong-type files are rejected client-side with a message before upload. Tested in Task 10 (unit).
5. **Drag edge cases.** Dropping into an empty column, onto the top or bottom of a column, or back into its own slot. Expected: a sensible position, no NaN, no duplicate positions between neighbors, and no write when nothing moved. Tested in Task 3 (`positionBetween` / `positionForDrop` unit tests).

---

## File Structure

```
.github/workflows/
  db-tests.yml                                 (modify) push only on main + PRs, concurrency group
  web.yml                                      (create) lint/typecheck/unit/build + integration + E2E
scripts/local-env.sh                           writes web/.env.local and web/.env.test.local from `supabase status`
supabase/
  config.jsonc                                 (modify) additional_redirect_urls, functions.accept-invite, local auth rate limit
  migrations/
    20261214000800_hardening.sql               Plan 1 follow-ups + boards_select split, storage delete check
    20261214000900_rpcs.sql                    create_team, accept_invite
    20261214001000_realtime.sql                supabase_realtime publication
  functions/accept-invite/index.ts             Edge Function (Deno)
  functions/accept-invite/deno.json
  tests/database/
    000-test-helpers.sql                       (modify) + tests.authenticate_as_service_role()
    090-hardening.test.sql
    100-rpcs.test.sql
    110-realtime.test.sql
web/
  package.json, package-lock.json, .nvmrc, .env.example, index.html
  vite.config.ts, vitest.config.ts, vitest.integration.config.ts, playwright.config.ts
  tsconfig.json, tsconfig.app.json, tsconfig.node.json, tsconfig.test.json, eslint.config.js
  src/
    main.tsx, App.tsx (routes), index.css
    lib/supabase.ts          typed client singleton (never imported by unit-tested lib modules)
    lib/database.types.ts    generated by `supabase gen types` (never hand-edited)
    lib/types.ts             Role and other shared type aliases (type-only imports)
    lib/rls.ts               RlsError, expectRows, expectRpc, describeError
    lib/permissions.ts       display-only role → action map
    lib/position.ts          card/column ordering math
    lib/safe-next.ts         redirect sanitizer
    lib/attachments.ts       path, sanitizing, validation
    lib/activity.ts          activity_log → sentence
    auth/AuthProvider.tsx, auth/RequireAuth.tsx, auth/LoginPage.tsx, auth/SignupPage.tsx, auth/ProfileMenu.tsx
    teams/api.ts, teams/TeamsPage.tsx, teams/TeamPage.tsx, teams/TeamSettingsPage.tsx
    invites/InvitePage.tsx
    boards/api.ts, boards/BoardPage.tsx, boards/ColumnView.tsx, boards/CardTile.tsx, boards/useBoardRealtime.ts, boards/ActivityFeed.tsx
    cards/api.ts, cards/CardDialog.tsx, cards/Comments.tsx, cards/Attachments.tsx
    components/ErrorBanner.tsx
  src/lib/*.test.ts          unit tests (colocated)
  tests/integration/helpers.ts, accept-invite.test.ts, realtime.test.ts
  e2e/fixtures/note.txt      small text file for the attachment E2E
  e2e/helpers.ts, auth.spec.ts, teams.spec.ts, invites.spec.ts, board.spec.ts, card.spec.ts, attachments.spec.ts, realtime.spec.ts
```

Routes: `/` → `/teams` when signed in, else `/login` (the landing page is Plan 3) · `/login` · `/signup` · `/teams` · `/teams/:teamId` (boards list) · `/teams/:teamId/settings` · `/boards/:boardId` (card dialog opens via `?card={cardId}`) · `/invite/:token`.

---

### Task 1: Database hardening (Plan 1 follow-ups) and CI trigger fix

Closes deferred items F6 (Ruling 12), the `team_invites` column grants, the leftover table privileges, the last-owner race, the missing feed index and the two Storage minors. It also fixes a blocker found in plan review: `boards_select` calls `private.can_read_board(id)`, which looks the board up in `boards` by id, so a member's `INSERT ... RETURNING` on `boards` fails with `42501` (the new row isn't visible to that lookup yet — the same trap as Ruling 2 on `teams`). Verified locally against the Plan 1 schema.

**Files:**
- Create: `supabase/migrations/20261214000800_hardening.sql`, `supabase/tests/database/090-hardening.test.sql`
- Modify: `.github/workflows/db-tests.yml`, `supabase/tests/database/070-activity-log.test.sql` (the tamper assertion changes from "0 rows" to `42501`, see Step 1)

**Interfaces:**
- Consumes: Plan 1 schema and `tests.*` helpers.
- Produces: `team_invites` insertable columns are exactly `team_id`, `role`. Index `activity_log_board_id_created_at_idx` on `activity_log (board_id, created_at desc)`. New public functions are not executable by `public`/`anon`/`authenticated` unless explicitly granted. New public tables get no TRUNCATE/REFERENCES/TRIGGER for API roles. Board select is split into `boards_select_public` (`anon, authenticated`, `using (is_public)`) and `boards_select_member` (`authenticated`, `using (private.is_team_member(team_id))`), so members can `insert ... returning` boards. The attachment uploader-delete branch also requires current team membership.

- [ ] **Step 1: Write the failing test** `090-hardening.test.sql` (begin / `plan(n)` / `finish()` / rollback, like the Plan 1 files). Assertions:

```sql
-- F6: a function created by postgres in public is not callable by API roles by default
create function public.zz_probe() returns int language sql as 'select 1';
select ok(not has_function_privilege('anon', 'public.zz_probe()', 'execute'), 'anon cannot execute new public functions');
select ok(not has_function_privilege('authenticated', 'public.zz_probe()', 'execute'), 'authenticated cannot execute new public functions');

-- team_invites: only team_id and role are client-settable
select ok(has_column_privilege('authenticated', 'public.team_invites', 'team_id', 'insert'));
select ok(has_column_privilege('authenticated', 'public.team_invites', 'role', 'insert'));
select ok(not has_column_privilege('authenticated', 'public.team_invites', c, 'insert'), 'no insert on ' || c)
  from unnest(array['id','token','created_by','expires_at','used_at','used_by']) c;
-- behaviour: owner cannot choose the token, but can create a normal invite
select tests.make_acme();
select tests.authenticate_as('alice');
select throws_ok($$ insert into public.team_invites (team_id, role, token) values (tests.id_of('teams','Acme'), 'member', 'chosen') $$, '42501');
select lives_ok($$ insert into public.team_invites (team_id, role) values (tests.id_of('teams','Acme'), 'member') $$);
select tests.clear_authentication();
select is((select length(token) from public.team_invites where team_id = tests.id_of('teams','Acme')), 48, 'server-generated token');

-- no API role holds TRUNCATE / REFERENCES / TRIGGER on any public table
select is_empty($$ select table_name, grantee, privilege_type from information_schema.table_privileges
  where table_schema = 'public' and grantee in ('anon','authenticated')
    and privilege_type in ('TRUNCATE','REFERENCES','TRIGGER') $$);
-- activity_log is read-only at the privilege level too; profiles rows come only from the signup trigger
select ok(not has_table_privilege('authenticated', 'public.activity_log', p), 'activity_log no ' || p)
  from unnest(array['insert','update','delete']) p;
select ok(not has_table_privilege(r, 'public.profiles', 'insert'), r || ' cannot insert profiles')
  from unnest(array['anon','authenticated']) r;
select ok(not has_column_privilege('anon', 'public.profiles', 'display_name', 'insert'));

select has_index('public', 'activity_log', 'activity_log_board_id_created_at_idx');

-- default privileges: a table created later by postgres gets no TRUNCATE/REFERENCES/TRIGGER for API roles
create table public.zz_probe_t (id int);
select ok(not has_table_privilege(r, 'public.zz_probe_t', p), r || ' no ' || p || ' on new tables')
  from unnest(array['anon','authenticated']) r, unnest(array['truncate','references','trigger']) p;

-- blocker fix: a member can create a board and read it back in the same statement
select tests.authenticate_as('bob');   -- bob is a member of Acme (tests.make_acme)
select lives_ok($$ insert into public.boards (team_id, name) values (tests.id_of('teams','Acme'), 'Returning probe') returning id $$,
  'member can insert ... returning on boards');
-- visibility is unchanged: an outsider still sees only public boards, anon still sees public boards
select tests.authenticate_as('eve');
select is((select count(*)::int from public.boards where team_id = tests.id_of('teams','Acme') and not is_public), 0,
  'outsider sees no private Acme boards');
select tests.authenticate_as_anon();
select is((select count(*)::int from public.boards where not is_public), 0, 'anon sees no private boards');
select tests.clear_authentication();
```
  Also add one Storage case: a former member can no longer delete their old uploads. As `postgres`, insert a `storage.objects` row in bucket `card-attachments` at `{acme_id}/{some_uuid}/old.txt` with `owner_id` = bob's id as text, then delete bob's `team_members` row for Acme. Then `select set_config('storage.allow_delete_query', 'true', true);` (otherwise `storage.protect_delete` raises, as in `060-storage.test.sql:85`), authenticate as bob and run a plain `delete from storage.objects;` with **no WHERE and no RETURNING**. Then `tests.clear_authentication()` and, as `postgres`, assert the object still exists (`is(count, 1)`, counting only `bucket_id = 'card-attachments' and name like acme_id || '/%'` so later seeds or fixtures can't skew it). Don't use `delete ... returning` for this check: under Plan 1 the select policy already hides the row from bob, so `returning` gives 0 rows before the fix too and proves nothing. The plain delete is the real hole: under Plan 1 it removes the object. (`tests.make_acme` creates `alice` owner, `bob` member, `victor` viewer of `Acme`, and `eve` as owner of `Eve Team` only.)
  **Update `070-activity-log.test.sql`:** after the `activity_log` revoke in Step 3, bob's `with u as (update activity_log set action = 'forged' returning 1) ...` (lines 29–30) aborts the whole file with `permission denied for table activity_log`. Replace those two lines with `select throws_ok($$ update activity_log set action = 'forged' $$, '42501', null, 'cannot update activity_log');` (the plan count stays 17). This is the only change to Plan 1 test files: the existing tests 030/050 cover board visibility and must keep passing unchanged.

- [ ] **Step 2: Run it and see it fail**
  Run: `supabase db reset && supabase test db`
  Expected: `090-hardening.test.sql` fails (probe executable, token insertable, TRUNCATE rows present, index missing, board insert-returning raises 42501, former member's plain delete removes the storage object). `070-activity-log.test.sql` now fails too: its updated tamper assertion expects `42501`, but Plan 1 still returns 0 rows. Files 001–060 and 080 still pass.

- [ ] **Step 3: Write `20261214000800_hardening.sql`**
  - Header comment: this supersedes the misleading `alter default privileges` comment in `20261214000100_core_schema.sql`, which never stripped PUBLIC's execute.
  - `alter default privileges for role postgres revoke execute on functions from public;` and `alter default privileges for role postgres in schema public revoke execute on functions from anon, authenticated;`. The second statement is already the current state (the default ACL for postgres in `public` is `{postgres=X,service_role=X}`); keep it as explicit documentation and say so in the comment rather than claiming it changes anything.
  - `revoke insert on public.team_invites from anon, authenticated; grant insert (team_id, role) on public.team_invites to authenticated;` (`created_by` keeps its `auth.uid()` default, and the policy still checks it).
  - `revoke truncate, references, trigger on all tables in schema public from anon, authenticated;` plus `alter default privileges for role postgres in schema public revoke truncate, references, trigger on tables from anon, authenticated;` (the first only covers existing tables; `pg_default_acl` still grants `arwdDxtm` on future ones).
  - Boards (blocker): `drop policy boards_select on public.boards;` then `create policy boards_select_public on public.boards for select to anon, authenticated using (is_public);` and `create policy boards_select_member on public.boards for select to authenticated using (private.is_team_member(team_id));`, each with a `comment on policy`. Two policies instead of one `or`, because `anon` has no execute on `private.is_team_member` and Postgres does not guarantee short-circuit evaluation. Comment: reading the row's own columns (not looking it up by id) is what makes `insert ... returning` work. `private.can_read_board` stays: other policies still use it.
  - Storage: `drop policy card_attachments_delete on storage.objects;` and recreate it with the uploader branch tightened to `(owner_id = (select auth.uid())::text and private.has_role_at_least(private.try_uuid((storage.foldername(name))[1]), 'member'))`; the owner branch is unchanged. Keep everything else from `20261214000500_storage.sql:37-44`: `for delete to authenticated` and the `bucket_id = 'card-attachments'` condition. Comment on the insert side: `owner_id` is set by the Storage API from the caller's JWT, and the `storage` schema is not exposed through PostgREST, so clients can't spoof it; no insert policy change.
  - `revoke insert, update, delete on public.activity_log from anon, authenticated;` and `revoke insert on public.profiles from anon, authenticated;`
  - Last-owner race: `create or replace function private.guard_last_owner()` with the same body plus, right after the `auth.uid() is null` early return, `perform 1 from public.teams t where t.id = old.team_id for no key update;` and a comment that it serializes concurrent owner removals on one team (the following `not exists` runs with a fresh READ COMMITTED snapshot after the lock wait). `for no key update` doesn't block FK inserts.
  - `create index activity_log_board_id_created_at_idx on public.activity_log (board_id, created_at desc);`

- [ ] **Step 4: Run all DB tests**
  Run: `supabase db reset && supabase test db`
  Expected: all files pass, including 020 (last-owner), 070 (updated tamper assertion) and 080 (demo).

- [ ] **Step 5: Fix the CI trigger in `db-tests.yml`**
  `on: push: branches: [main]` plus `pull_request:`, and add `concurrency: { group: db-tests-${{ github.ref }}, cancel-in-progress: true }`. This closes the "double runs on PRs" deferred item.

- [ ] **Step 6: Commit**
  `git add supabase/migrations/20261214000800_hardening.sql supabase/tests/database/090-hardening.test.sql supabase/tests/database/070-activity-log.test.sql .github/workflows/db-tests.yml`
  `git commit -m "fix(db): board insert-returning, default privileges, invite column grants, last-owner lock, feed index"`

---

### Task 2: `create_team` and `accept_invite` SQL functions

**Files:**
- Create: `supabase/migrations/20261214000900_rpcs.sql`, `supabase/tests/database/100-rpcs.test.sql`
- Modify: `supabase/tests/database/000-test-helpers.sql` (add `tests.authenticate_as_service_role()`)

**Interfaces:**
- Consumes: Task 1 (default privileges, so both functions need explicit grants).
- Produces:
  - `public.create_team(p_name text) returns uuid`: `security definer`, `set search_path = ''`, raises `42501` when `auth.uid()` is null (defense in depth: `anon` is already stopped by the missing execute grant, which also raises `42501`, so the test below can't tell the two apart; say so in a comment). Inserts `teams (name, created_by)` with `created_by = auth.uid()` (the existing triggers add the owner row and the demo flag) and returns the new id. `grant execute ... to authenticated` only.
  - `public.accept_invite(p_token text, p_user_id uuid) returns uuid` (the team id): `security definer`, `set search_path = ''`. `grant execute ... to service_role` only.
  - `tests.authenticate_as_service_role() returns void`: sets role `service_role` and claims `{"role":"service_role"}` (local).

- [ ] **Step 1: Add `tests.authenticate_as_service_role()` to `000-test-helpers.sql`** (same style as `authenticate_as_anon`). Also grant `usage` on schema `tests` and `execute` on all its functions to `service_role`, because the 100 tests call `tests.id_of` / `tests.get_user_id` while impersonating it.

- [ ] **Step 2: Write the failing test** `100-rpcs.test.sql`:

```sql
select tests.make_acme();
select tests.create_user('zoe');
select tests.create_user('dina', 'demo');
select tests.create_user('nina');
select tests.create_user('oscar');

-- create_team
select tests.authenticate_as('zoe');
select isnt(public.create_team('Zoe Team'), null, 'create_team returns the id');
select is((select count(*)::int from public.teams where name = 'Zoe Team'), 1, 'creator sees the new team');
select is((select role::text from public.team_members tm join public.teams t on t.id = tm.team_id
           where t.name = 'Zoe Team' and tm.user_id = tests.get_user_id('zoe')), 'owner');
select throws_ok($$ select public.create_team('') $$, '23514');
select tests.authenticate_as('dina');
select public.create_team('Dina Team');
select tests.clear_authentication();
select is((select is_demo from public.teams where name = 'Dina Team'), true, 'demo users create demo teams');
select is((select is_demo from public.teams where name = 'Zoe Team'), false);
select tests.authenticate_as_anon();
select throws_ok($$ select public.create_team('x') $$, '42501');

-- accept_invite is service-role only
select tests.clear_authentication();
insert into public.team_invites (team_id, role, created_by, token)
  values (tests.id_of('teams','Acme'), 'member', tests.get_user_id('alice'), 'tok-ok'),
         (tests.id_of('teams','Acme'), 'viewer', tests.get_user_id('alice'), 'tok-bob'),
         (tests.id_of('teams','Acme'), 'member', tests.get_user_id('alice'), 'tok-old');
update public.team_invites set expires_at = now() - interval '1 minute' where token = 'tok-old';
select tests.authenticate_as('nina');
select throws_ok($$ select public.accept_invite('tok-ok', tests.get_user_id('nina')) $$, '42501');

select tests.authenticate_as_service_role();
select is(public.accept_invite('tok-ok', tests.get_user_id('nina')), tests.id_of('teams','Acme'));
select throws_ok($$ select public.accept_invite('tok-ok', tests.get_user_id('oscar')) $$, 'P0001', 'invite_used: invite was already used');
select throws_ok($$ select public.accept_invite('tok-old', tests.get_user_id('oscar')) $$, 'P0001', 'invite_expired: invite has expired');
select throws_ok($$ select public.accept_invite('nope', tests.get_user_id('oscar')) $$, 'P0001', 'invite_not_found: invite does not exist');
select throws_ok($$ select public.accept_invite('tok-bob', tests.get_user_id('bob')) $$, 'P0001', 'already_member: you are already a member of this team');
select tests.clear_authentication();
select is((select role::text from public.team_members where user_id = tests.get_user_id('nina')), 'member');
select is((select used_by from public.team_invites where token = 'tok-ok'), tests.get_user_id('nina'));
select ok((select used_at is not null from public.team_invites where token = 'tok-ok'));
select ok((select used_at is null from public.team_invites where token = 'tok-bob'), 'already_member does not consume the invite');
select is((select actor_id from public.activity_log where action = 'team_members.insert'
           and details->>'user_id' = tests.get_user_id('nina')::text), tests.get_user_id('nina'),
          'the joiner is the logged actor');
```

- [ ] **Step 3: Run it and see it fail**
  Run: `supabase test db`. Expected: 100 fails with "function public.create_team(unknown) does not exist".

- [ ] **Step 4: Write `20261214000900_rpcs.sql`**
  - `create_team` as in Interfaces, with a comment explaining why it exists (Plan 1 Ruling 2: `teams_select` requires membership, so end-user `INSERT ... RETURNING` fails).
  - `accept_invite` algorithm, in order:
    1. `select ... from public.team_invites where token = p_token for update`. If not found → `invite_not_found: invite does not exist`.
    2. If `used_at is not null` → `invite_used: invite was already used`. If `expires_at <= now()` → `invite_expired: invite has expired`.
    3. If `p_user_id` is already in `team_members` for that team → `already_member: you are already a member of this team`.
    4. `perform set_config('request.jwt.claims', json_build_object('sub', p_user_id, 'role', 'authenticated')::text, true);` so `log_activity` records the joiner as actor and the demo guard applies to the insert as it would for that user. Add a comment saying so, and that `is_local = true` keeps the claims until the **end of the transaction**, not the end of the function: later statements in the same transaction still see `auth.uid()` = the joiner. That's harmless under PostgREST (one RPC call per transaction), but tests must call `tests.clear_authentication()` right after the service-role block (as the 100 test above does) before running anything as `postgres`, or `demo_guard` and friends fire against the joiner.
    5. Insert the `team_members` row with the invite's role, then `update team_invites set used_at = now(), used_by = p_user_id`, then return `team_id`. Wrap the insert in `begin ... exception when unique_violation then raise ... 'already_member: ...'` so the same user accepting two different invites to one team at once gets `already_member`, not a `23505` (→ 500).
    All errors use `errcode = 'P0001'` and the exact messages above. A `demo_guard:` error from the insert (invite into a demo team) is left to propagate unchanged; the Edge Function maps it (Task 4). This path is defense in depth and currently unreachable: invites can't be created on demo teams, and `teams.is_demo` can't change after creation. Say so in the comment, and don't write a test for it (neither pgTAP nor integration).
  - `revoke execute on function ... from public, anon, authenticated;` plus the explicit grants from Interfaces. `comment on function` for each, in plain English.

- [ ] **Step 5: Run all DB tests**
  Run: `supabase db reset && supabase test db`. Expected: all pass.

- [ ] **Step 6: Commit**
  `git commit -m "feat(db): create_team and service-role-only accept_invite functions"` (stage the 3 files).

---

### Task 3: Web app scaffold, typed client, pure RLS/ordering helpers, CI checks

**Files:**
- Create: everything under `web/` listed in File Structure except feature folders: `package.json`, `.nvmrc`, `.env.example`, `index.html`, `vite.config.ts`, `vitest.config.ts`, tsconfigs, `eslint.config.js`, `tsconfig.test.json`, `src/main.tsx`, `src/App.tsx`, `src/index.css`, `src/lib/supabase.ts`, `src/lib/database.types.ts`, `src/lib/types.ts`, `src/lib/rls.ts`, `src/lib/rls.test.ts`, `src/lib/position.ts`, `src/lib/position.test.ts`, `src/lib/permissions.ts`, `src/lib/permissions.test.ts`, `src/components/ErrorBanner.tsx`; `scripts/local-env.sh`; `.github/workflows/web.yml` (job `checks` only).
- Modify: `.gitignore` (add `!.env.example`, `web/node_modules/`, `web/dist/`, `web/test-results/`, `web/playwright-report/`), root `README.md` (a "Local development" section).

**Interfaces:**
- Produces:
  - `supabase: SupabaseClient<Database>` exported from `src/lib/supabase.ts`. Built from `import.meta.env.VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`, throws a readable error at startup if either is missing. Auth options: `flowType: 'pkce'`, `detectSessionInUrl: true`, default (localStorage) storage. Plan 3 switches demo sessions to sessionStorage.
  - `type Role = 'owner' | 'member' | 'viewer'` (alias of `Database['public']['Enums']['team_role']`), exported from `src/lib/types.ts`, which imports only (type-only) from `database.types.ts`. **Rule:** unit-tested `lib/*` modules (`rls.ts`, `position.ts`, `permissions.ts`, later `safe-next.ts`, `attachments.ts`, `activity.ts`) never import `supabase.ts` and use `import type` for anything from `types.ts` / `database.types.ts` / `@supabase/supabase-js`. `supabase.ts` throws at import time when the env vars are missing, and the CI `checks` job has no `.env.local`, so a value import would break `test:unit` in CI.
  - `class RlsError extends Error { kind: 'rejected' | 'filtered' | 'guard'; code: string | null; constructor(kind, code: string | null, message: string) }`. Assign the fields explicitly in the constructor body: the Vite template enables `erasableSyntaxOnly`, which forbids constructor parameter properties.
  - `expectRows<T>(res: { data: T[] | null; error: PostgrestError | null }): T[]`: `42501` → `RlsError('rejected')`; `P0001` with a message starting `demo_guard:` or `last_owner:` → `RlsError('guard')`; empty array → `RlsError('filtered', code null)`; other errors → rethrown as plain `Error(message)`; otherwise returns `data`.
  - `expectRpc<T>(res: { data: T | null; error: PostgrestError | null }): T`: same mapping without the empty-array rule.
  - `describeError(e: unknown): string`: user-facing text. `filtered` → `"Filtered out by RLS: you can't see or change this row."`; `rejected` → `"Rejected by RLS (42501): " + message`; `guard` → the message after the prefix; other → `message`.
  - `positionBetween(before: number | null, after: number | null): number` and `positionForDrop(siblings: number[], index: number): number`. `siblings` = the target column's positions sorted ascending, *excluding* the moved card, and `index` = the drop index within that list.
  - `can(role: Role | null, action: Action, ctx?: { isAuthor?: boolean; isCreator?: boolean; isUploader?: boolean }): boolean`, where `type Action = 'team.rename' | 'team.delete' | 'members.manage' | 'invites.manage' | 'board.create' | 'board.rename' | 'board.delete' | 'board.publish' | 'column.create' | 'column.edit' | 'column.delete' | 'card.create' | 'card.edit' | 'card.delete' | 'comment.create' | 'comment.edit' | 'comment.delete' | 'attachment.read' | 'attachment.upload' | 'attachment.delete'`. The values mirror spec §8.2 exactly. It's display-only (Plan 3's "what you can do here" table reads it).
  - `vitest.config.ts` sets `test.include: ['src/**/*.test.{ts,tsx}']`, so Playwright specs in `e2e/` and integration tests in `tests/integration/` are never picked up by `test:unit`.
  - npm scripts: `dev`, `build`, `preview`, `lint`, `typecheck` (`tsc -b`, with `noEmit: true` set in the tsconfigs as the Vite template does; don't pass `--noEmit` together with `-b`), `test:unit` (`vitest run`), `test:integration` (`vitest run -c vitest.integration.config.ts`), `test:e2e` (`playwright test`), `gen:types` (`supabase gen types typescript > src/lib/database.types.ts`, run from `web/`; no `--local` (deprecated in CLI 3.6, removed in v4, and the local stack is the default) and no `--workdir` (the CLI finds `supabase/` by searching upward)).
  - `tsconfig.test.json`: covers `e2e/**`, `tests/integration/**`, `vitest.config.ts`, `vitest.integration.config.ts` and `playwright.config.ts` (Node types, `noEmit: true`), and is listed in `tsconfig.json`'s `references` next to `tsconfig.app.json` / `tsconfig.node.json`. Without it `tsc -b` checks only `src` (the template's `tsconfig.app.json` includes only `src`), and Vitest/Playwright strip types without checking them. Make sure each config file is included by exactly one tsconfig (remove the Vitest/Playwright configs from `tsconfig.node.json` if it picks them up).
  - `scripts/local-env.sh`: reads `supabase status -o env` and writes `web/.env.local` (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`) and `web/.env.test.local` (the same plus `SUPABASE_SERVICE_ROLE_KEY`). CLI 3.6 prints both the legacy JWT keys (`ANON_KEY` / `SERVICE_ROLE_KEY`) and the new `PUBLISHABLE_KEY` / `SECRET_KEY`. Prefer the legacy JWT keys while they exist, fall back to the new ones, and fail loudly if neither is present.

- [ ] **Step 1: Scaffold** with `npm create vite@latest web -- --template react-ts --no-interactive` (non-interactive, so the step can't hang on a prompt; if the flag is rejected, pipe `yes ''` or use the CLI's equivalent), then add the dependencies from Tech Stack. Set Vite `server`/`preview` to `127.0.0.1:3000` with `strictPort`. Enable TS `strict` and `noUncheckedIndexedAccess`. Add `src/lib/database.types.ts` to ESLint's `ignores` (and to any formatter ignore file), so the CI diff against freshly generated types in Task 4 stays byte-exact. Run `npm run gen:types`.
  Check: `npm run build` succeeds, and `npm run dev` serves a placeholder page at `http://127.0.0.1:3000`.

- [ ] **Step 2: Write the failing unit tests**

```ts
// rls.test.ts
it('maps 42501 to rejected', () => {
  expect(() => expectRows({ data: null, error: pgErr('42501', 'new row violates row-level security policy') }))
    .toThrowError(expect.objectContaining({ kind: 'rejected', code: '42501' }));
});
it('maps an empty result to filtered', () => {
  expect(() => expectRows({ data: [], error: null })).toThrowError(expect.objectContaining({ kind: 'filtered' }));
});
it('maps demo_guard and last_owner to guard', () => { /* P0001 + 'demo_guard: boards is locked...' and 'last_owner: ...' */ });
it('returns rows when present', () => { expect(expectRows({ data: [{ id: 1 }], error: null })).toEqual([{ id: 1 }]); });
it('describes errors', () => {
  expect(describeError(new RlsError('filtered', null, ''))).toBe("Filtered out by RLS: you can't see or change this row.");
  expect(describeError(new RlsError('guard', 'P0001', 'demo_guard: boards is locked in the shared demo')))
    .toBe('boards is locked in the shared demo');
});

// position.test.ts
expect(positionBetween(null, null)).toBe(1);
expect(positionBetween(3, null)).toBe(4);
expect(positionBetween(null, 1)).toBe(0);
expect(positionBetween(1, 2)).toBe(1.5);
expect(positionForDrop([], 0)).toBe(1);            // empty column
expect(positionForDrop([1, 2, 3], 0)).toBe(0);     // top
expect(positionForDrop([1, 2, 3], 3)).toBe(4);     // bottom
expect(positionForDrop([1, 2, 3], 1)).toBe(1.5);   // between
// never NaN, and strictly between neighbours even when they are very close
const p = positionForDrop([1, 1 + 1e-9], 1); expect(p).toBeGreaterThan(1); expect(p).toBeLessThan(1 + 1e-9);

// permissions.test.ts — table-driven over spec §8.2, e.g.
expect(can('viewer', 'card.edit')).toBe(false);
expect(can('member', 'card.delete', { isCreator: false })).toBe(false);
expect(can('member', 'card.delete', { isCreator: true })).toBe(true);
expect(can('member', 'board.publish')).toBe(false);
expect(can('owner', 'board.publish')).toBe(true);
expect(can('member', 'comment.edit', { isAuthor: true })).toBe(true);
expect(can('owner', 'comment.edit', { isAuthor: false })).toBe(false);
expect(can('owner', 'comment.delete', { isAuthor: false })).toBe(true);
expect(can('viewer', 'attachment.read')).toBe(true);
expect(can(null, 'card.create')).toBe(false);
```

- [ ] **Step 3: Run them and see them fail**
  Run: `cd web && npm run test:unit`. Expected: FAIL (modules not found).

- [ ] **Step 4: Implement `rls.ts`, `position.ts`, `permissions.ts`, `supabase.ts`**, plus `ErrorBanner` (`role="alert"`, renders `describeError(error)`). `App.tsx` holds the router with placeholder routes and a `QueryClientProvider`.

- [ ] **Step 5: Run checks**
  Run: `npm run lint && npm run typecheck && npm run test:unit && npm run build`. Expected: all pass.

- [ ] **Step 6: Add CI job `checks` in `web.yml`** (workflow level: `on: push: branches: [main]`, `pull_request`, `concurrency`; job level only: `defaults.run.working-directory: web`. Do **not** set `defaults` at workflow level, because the `integration` job runs scripts from the repo root). Steps: `actions/setup-node` with `node-version-file: web/.nvmrc`, `cache: npm` and `cache-dependency-path: web/package-lock.json` (`defaults.run.working-directory` doesn't apply to `with:` inputs, so without it setup-node looks for a lock file in the repo root and fails), `npm ci`, a step `! grep -rn "SERVICE_ROLE\|service_role" src` named "No service role in frontend", then lint, typecheck, unit tests, build. `timeout-minutes: 10`.

- [ ] **Step 7: Document local development** in the root `README.md` (short): `supabase start`, `./scripts/local-env.sh`, `cd web && npm ci && npm run dev`, the local demo logins `alice@demo.local` / `local-dev-password`, and that `npm run gen:types` must be rerun after migrations.

- [ ] **Step 8: Commit** `feat(web): scaffold React app with typed Supabase client and RLS result helpers`.

---

### Task 4: `accept-invite` Edge Function and the integration test harness

**Files:**
- Create: `supabase/functions/accept-invite/index.ts`, `supabase/functions/accept-invite/deno.json` (via `supabase functions new accept-invite --auth user` in Step 3), `web/vitest.integration.config.ts`, `web/tests/integration/helpers.ts`, `web/tests/integration/accept-invite.test.ts`
- Modify: `supabase/config.jsonc` (function entry with `verify_jwt: true`, written by `--auth user`), `.github/workflows/web.yml` (job `integration`)

**Interfaces:**
- Consumes: `public.accept_invite` (Task 2).
- Produces:
  - HTTP contract `POST /functions/v1/accept-invite`, body `{ "token": string }`, with the user's `Authorization: Bearer <access token>`:
    `200 { team_id }` · `400 { error: 'bad_request' }` (token missing, not a string, or > 128 chars) · `401 { error: 'unauthorized' }` · `404 { error: 'invite_not_found' }` · `410 { error: 'invite_expired' }` · `409 { error: 'invite_used' }` · `409 { error: 'already_member' }` · `403 { error: 'demo_guard' }` (invite into a demo team; `P0001` with prefix `demo_guard:`; defense in depth, unreachable today (see Task 2), so it has no test) · `405` for other methods · `500 { error: 'internal' }` (anything unmapped). `OPTIONS` → `204` with CORS headers (`Access-Control-Allow-Origin: *`, allow headers `authorization, x-client-info, apikey, content-type`). Every response is JSON with CORS headers.
  - `vitest.integration.config.ts`: `test.include: ['tests/integration/**/*.test.ts']`, `test.environment: 'node'`, `test.env: loadEnv('test', process.cwd(), '')` (from `vite`), so `web/.env.test.local` lands in `process.env`. Vitest does not load it otherwise.
  - Test helpers in `helpers.ts`: `admin` (service-role client, `persistSession: false`); `createUser(displayName: string): Promise<{ id: string; email: string; client: SupabaseClient<Database> }>` (admin `createUser` with `email_confirm: true` and a random `e2e-<uuid>@test.local` email, then password sign-in on a fresh anon client); `createTeamWithBoard(owner: TestUser): Promise<{ teamId: string; boardId: string; columnId: string }>` (via `create_team` + inserts as the owner); `createInvite(owner: TestUser, teamId: string, role: 'member' | 'viewer'): Promise<string>` (returns the token); `invokeAccept(user: TestUser | null, token: unknown): Promise<{ status: number; body: unknown }>` (raw `fetch`, so status codes are visible).

- [ ] **Step 1: Write the failing integration tests** `accept-invite.test.ts`:

```ts
it('joins the team with the invite role', async () => {
  const token = await createInvite(alice, teamId, 'viewer');
  expect(await invokeAccept(bob, token)).toEqual({ status: 200, body: { team_id: teamId } });
  const { data } = await bob.client.from('team_members').select('role').eq('team_id', teamId).eq('user_id', bob.id);
  expect(data).toEqual([{ role: 'viewer' }]);
});
it('rejects a used invite', async () => { /* second user → 409 { error: 'invite_used' } */ });
it('rejects an expired invite', async () => { /* admin.update expires_at to the past → 410 */ });
it('rejects an unknown token', async () => { /* → 404 */ });
it('reports already_member without consuming the invite', async () => { /* alice accepts own team invite → 409; used_at still null */ });
it('requires a signed-in user', async () => { expect((await invokeAccept(null, 'x')).status).toBe(401); });
it('validates the body', async () => { expect((await invokeAccept(bob, 42)).status).toBe(400); });
it('answers the browser CORS preflight (local gateway)', async () => {
  // The browser calls the function cross-origin (127.0.0.1:3000 → :54321). Locally, Kong answers OPTIONS
  // itself (200 + Access-Control-Allow-Origin: *) without forwarding it, so this checks the local gateway only;
  // the handler's own OPTIONS → 204 branch runs only on the hosted platform (checked after deploy, Plan 5).
  const res = await fetch(`${process.env.VITE_SUPABASE_URL}/functions/v1/accept-invite`, {
    method: 'OPTIONS',
    headers: { Origin: 'http://127.0.0.1:3000', 'Access-Control-Request-Method': 'POST',
               'Access-Control-Request-Headers': 'authorization, content-type, apikey, x-client-info' },
  });
  expect([200, 204]).toContain(res.status);
  expect(res.headers.get('access-control-allow-origin')).toBeTruthy();
});
it('lets exactly one of two parallel accepts win', async () => {
  const token = await createInvite(alice, teamId, 'member');
  const results = await Promise.all([invokeAccept(carol, token), invokeAccept(dave, token)]);
  expect(results.map(r => r.status).sort()).toEqual([200, 409]);
});
it('maps a parallel double-join by one user to already_member', async () => {
  const [t1, t2] = [await createInvite(alice, teamId, 'member'), await createInvite(alice, teamId, 'viewer')];
  const results = await Promise.all([invokeAccept(frank, t1), invokeAccept(frank, t2)]);
  expect(results.map(r => r.status).sort()).toEqual([200, 409]);   // never 500
});
```

- [ ] **Step 2: Run them and see them fail**
  The auth rate limit `auth.rate_limit.sign_in_sign_ups` in `supabase/config.jsonc` is 30 per 5 minutes per IP. Integration and E2E runs create and sign in many users (plus Playwright retries), which would hit `429`. Raise it to `1000` in this step with a comment that it only affects the local stack (hosted limits are set in the dashboard).
  Any change to `supabase/config.jsonc` (this rate limit, the function entry) takes effect only after `supabase stop && supabase start`.
  Confirm GoTrue accepts the `@test.local` domain before relying on it (the helpers here and in Task 5 use it): `curl -s -X POST http://127.0.0.1:54321/auth/v1/signup -H "apikey: $(supabase status -o env | grep '^ANON_KEY=' | cut -d= -f2- | tr -d '"')" -H 'content-type: application/json' -d "{\"email\":\"e2e-probe-$(date +%s)@test.local\",\"password\":\"e2e-password-1\"}"` must return a user, not `email_address_invalid`. If it's rejected, use `@example.com` in all E2E and integration helpers instead. (The probe user stays until the next `db reset`; that's fine.)
  Run: `supabase stop && supabase start && ./scripts/local-env.sh && cd web && npm run test:integration`. Expected: FAIL (the function isn't scaffolded yet, so the gateway answers 404; in any case the statuses don't match the contract). The CORS preflight test already passes at this point, because the local gateway answers it (see the test comment).

- [ ] **Step 3: Scaffold and implement `index.ts`**
  Run `supabase functions new accept-invite --auth user`. In CLI 3.6 `--auth` takes `none|apikey|user` and defaults to `apikey` (expects the publishable key in an `apikey` header). Every mode writes a `functions.accept-invite` entry into `config.jsonc`, but only `user` sets `verify_jwt: true` (the others write `false`). Check that entry, then **replace the generated `index.ts` entirely** with the implementation below. The command also generates `.npmrc` and a `deno.json` that imports `@supabase/server` and `jsr:@supabase/functions-js@^2`: prune `deno.json` to the imports `index.ts` actually uses, and commit `.npmrc` only if it has content the runtime needs (otherwise delete it). Restart the stack (`supabase stop && supabase start`) so the config entry takes effect.
  Use `npm:@supabase/supabase-js@2`. Resolve the user with a client built from `SUPABASE_URL` + `SUPABASE_ANON_KEY` and the request's `Authorization` header (`auth.getUser()`; failure → 401). Then call `rpc('accept_invite', { p_token, p_user_id: user.id })` on a client built with `SUPABASE_SERVICE_ROLE_KEY`, and map the `P0001` message prefixes to the contract. Top-of-file comment: the service role is used *only* for this one validated call (spec §8.3). It never trusts invite columns from the client: only `token` is read from the body. If CLI 3.6's runtime injects differently named key variables, read those and note it in the comment.

- [ ] **Step 4: Run the tests**
  Run: `npm run test:integration`. Expected: PASS.

- [ ] **Step 5: Add CI job `integration` in `web.yml`** (`needs: checks`, `timeout-minutes: 25`, no job-level `defaults`; steps run from the repo root): checkout, `actions/setup-node` with `node-version-file: web/.nvmrc` and npm cache (`cache-dependency-path: web/package-lock.json`), `supabase/setup-cli@v1` (version `3.6.0`), `supabase start -x studio,imgproxy,vector,logflare` (skips services the tests don't use: faster startup, no analytics flakiness), a "generated types are up to date" step (`supabase gen types typescript > /tmp/types.ts && diff /tmp/types.ts web/src/lib/database.types.ts`), `./scripts/local-env.sh`, then `npm ci` and `npm run test:integration` each with `working-directory: web`. Task 5 appends the E2E steps to this job (also with `working-directory: web`).

- [ ] **Step 6: Commit** `feat(functions): accept-invite Edge Function with integration tests`.

---

### Task 5: Auth (email/password, GitHub button, sessions, profile)

**Files:**
- Create: `web/src/auth/*` (see File Structure), `web/src/lib/safe-next.ts`, `web/src/lib/safe-next.test.ts`, `web/playwright.config.ts`, `web/e2e/helpers.ts`, `web/e2e/auth.spec.ts`
- Modify: `web/src/App.tsx`, `supabase/config.jsonc` (`additional_redirect_urls` gains `http://127.0.0.1:3000/**`), `.github/workflows/web.yml` (E2E steps)

**Interfaces:**
- Produces:
  - `useAuth(): { session: Session | null; user: User | null; loading: boolean }` (from `AuthProvider`, subscribed via `onAuthStateChange`).
  - `useProfile(): UseQueryResult<{ id: string; display_name: string; avatar_url: string | null }>`.
  - `<RequireAuth>`: redirects to `/login?next=<current path+search>` while signed out.
  - `safeNext(next: string | null): string`: returns `/teams` if `next` contains any ASCII control character or whitespace (`/[\u0000-\u001F\u007F\s]/` — URL parsers strip tabs/newlines, so `/\t/evil.example` becomes `//evil.example`). Otherwise returns `next` only if it starts with `/`, doesn't start with `//` or `/\`, and contains no `:` before the first `/` segment; else `/teams`.
  - `useGithubEnabled(): boolean`: fetches `${VITE_SUPABASE_URL}/auth/v1/settings` once (header `apikey: VITE_SUPABASE_ANON_KEY`) and returns `external.github === true`; `false` while loading or on error.
  - E2E helpers: `signUp(page: Page, displayName: string): Promise<{ email: string; password: string }>` (random `e2e-<uuid>@test.local`, password `e2e-password-1`), `logIn(page, email, password)`, `logOut(page)`. (Task 7 adds `inviteAndJoin`.)
  - Until Task 6 replaces it, the `/teams` route renders a placeholder page with the heading `Your teams`, inside the same layout as the header (`Account` menu with the display name), so `auth.spec.ts` can pass in this task.
- UI copy the tests rely on: login page heading `Log in`, labels `Email` and `Password`, buttons `Log in` and `Continue with GitHub` (rendered disabled, with the hint `GitHub login is not configured here`, when `useGithubEnabled()` is false), link `Sign up`. Signup page heading `Sign up` with labels `Display name`, `Email`, `Password` and button `Create account`. If signup returns no session (hosted email confirmation), show `Check your email to confirm your account.` Header button `Account` opens a menu with `Edit display name` and `Log out`.

- [ ] **Step 1: Write the failing tests**
  - `safe-next.test.ts`: `safeNext('/invite/abc') === '/invite/abc'`, `safeNext('/boards/1?card=2') === '/boards/1?card=2'`, and each of `null`, `''`, `'https://evil.example'`, `'//evil.example'`, `'/\\evil.example'`, `'javascript:alert(1)'`, `'/\t/evil.example'`, `'/\n/evil.example'` → `'/teams'`.
  - `e2e/auth.spec.ts`: (0) locally GitHub is off, so `Continue with GitHub` is disabled; (1) sign up → lands on `/teams` showing the heading `Your teams` and the display name in the header; (2) log out → `/login`; log in again → `/teams`; (3) a wrong password shows an `alert` containing `Invalid login credentials`; (4) visiting `/teams` signed out redirects to `/login?next=%2Fteams`, and logging in returns to `/teams`; (5) `Edit display name` → `Renamed` → the header shows `Renamed` after reload.
  - `playwright.config.ts`: `webServer: { command: 'npm run dev', url: 'http://127.0.0.1:3000', reuseExistingServer: !process.env.CI }`, Chromium only, `retries: process.env.CI ? 1 : 0`, trace `on-first-retry`.

- [ ] **Step 2: Run and see failure**
  Run: `npm run test:unit -- safe-next && npm run test:e2e -- auth`. Expected: FAIL.

- [ ] **Step 3: Implement** the auth pages and provider. GitHub uses `signInWithOAuth({ provider: 'github', options: { redirectTo: origin + safeNext(next) } })`. GitHub stays disabled locally (owner setup step, spec §8.13). `signInWithOAuth` navigates away, so a disabled provider can't be reported through `ErrorBanner`; that's why the button is disabled from `useGithubEnabled()` instead. After editing `additional_redirect_urls` in `config.jsonc`, run `supabase stop && supabase start` before the E2E run. `ProfileMenu` updates `profiles.display_name` via `.update({...}).eq('id', user.id).select('id, display_name, avatar_url')` + `expectRows`.

- [ ] **Step 4: Run tests**
  Run: `npm run test:unit && npm run test:e2e -- auth`. Expected: PASS.

- [ ] **Step 5: Extend CI job `integration`** with `npx playwright install --with-deps chromium` and `npm run test:e2e`, and upload `web/playwright-report` as an artifact on failure.

- [ ] **Step 6: Commit** `feat(web): email/password auth, GitHub button, profile display name`.

---

### Task 6: Teams list, create team, team settings

**Files:**
- Create: `web/src/teams/api.ts`, `TeamsPage.tsx`, `TeamPage.tsx` (header + boards placeholder until Task 8), `TeamSettingsPage.tsx`, `web/e2e/teams.spec.ts`

**Interfaces:**
- Consumes: `create_team` (Task 2), `expectRows`/`expectRpc`/`describeError`, `can` (Task 3).
- Produces (all TanStack Query hooks with query keys `['teams']`, `['team', teamId]`, `['members', teamId]`, `['invites', teamId]`):
  - `useTeams()` → `{ id, name, is_demo, role }[]` (`teams` joined with the caller's `team_members` row).
  - `useMyRole(teamId: string): Role | null`.
  - `useMembers(teamId)` → `{ user_id, role, profile: { id, display_name, avatar_url } }[]`, via `team_members.select('user_id, role, profile:profiles(id, display_name, avatar_url)')`.
  - Mutations: `createTeam(name): Promise<string>`, `renameTeam(teamId, name)`, `deleteTeam(teamId)`, `setMemberRole(teamId, userId, role)`, `removeMember(teamId, userId)` (also used for "Leave team"), `createInvite(teamId, role: 'member' | 'viewer'): Promise<{ token: string; expires_at: string }>`, `revokeInvite(inviteId)`, `useInvites(teamId)` (unused invites only: `used_at is null`).
  - Invite link format: `${window.location.origin}/invite/${token}`.
- UI copy: `Your teams`, button `Create team` → dialog field `Team name` + button `Create`. Team page links `Settings`. Settings sections `Members` (per-row role `select` labelled `Role for {name}`, button `Remove {name}`), `Invites` (`Create invite` with role select `Invite role`, read-only link field `Invite link`, `Copy`, `Revoke`), `Danger zone` (`Rename team`, `Delete team` with a confirm dialog, and `Leave team`). Non-owners see only `Members` (read-only) and `Leave team`.

- [ ] **Step 1: Write the failing E2E** `teams.spec.ts`: (1) sign up, create `QA Team` → appears in `Your teams`, opening it shows `QA Team` and the settings show the user as `owner`; (2) rename to `QA Team 2` → list updates; (3) `Create invite` with role `viewer` → the `Invite link` value matches `/\/invite\/[0-9a-f]{48}$/`, and `Revoke` removes it; (4) `Leave team` as the only owner shows an alert containing `a team must keep at least one owner` (the last-owner guard surfaced via `describeError`); (5) `Delete team` → confirm → the team is gone from the list.

- [ ] **Step 2: Run and see failure** (`npm run test:e2e -- teams`).

- [ ] **Step 3: Implement.** Gate controls with `can(role, ...)`. Every mutation goes through `expectRows`/`expectRpc` and shows `describeError` in an `ErrorBanner`. On success, invalidate the affected query keys. After `Leave team`, navigate to `/teams`.

- [ ] **Step 4: Run tests** `npm run test:e2e -- teams` and `npm run typecheck`. Expected: PASS.

- [ ] **Step 5: Commit** `feat(web): teams list, create team via RPC, team settings and invites`.

---

### Task 7: Invite acceptance page

**Files:**
- Create: `web/src/invites/InvitePage.tsx`, `web/e2e/invites.spec.ts`
- Modify: `web/e2e/helpers.ts` (add `inviteAndJoin`)

**Interfaces:**
- Consumes: the `accept-invite` HTTP contract (Task 4) via `supabase.functions.invoke('accept-invite', { body: { token } })`, `safeNext` and `RequireAuth` (Task 5), `createInvite` (Task 6).
- Produces: route `/invite/:token`. It is wrapped in `RequireAuth`, so a signed-out visitor goes through `/login?next=/invite/{token}` and comes back. The page shows a button `Join team`. On 200 it invalidates `['teams']` and navigates to `/teams/{team_id}`. Error copy by code: `invite_not_found` → `This invite link is not valid.`, `invite_expired` → `This invite has expired. Ask the team owner for a new one.`, `invite_used` → `This invite was already used.`, `already_member` → `You are already a member of this team.` plus a link `Open team` (team id unknown, so link to `/teams`), `demo_guard` → `Demo teams can't take new members.`, anything else → `Something went wrong. Try again.` Read the error code from `FunctionsHttpError.context.json()`.
- Produces (E2E helper): `inviteAndJoin(ownerPage: Page, teamId: string, role: 'member' | 'viewer', joinerPage: Page): Promise<void>`: the owner creates an invite in team settings and reads the `Invite link`; the joiner (already signed in) opens it and clicks `Join team`, then waits for the team page. Used by Tasks 8–11 to add a viewer or member.

- [ ] **Step 1: Write the failing E2E** `invites.spec.ts` (two browser contexts): the owner creates a `member` invite and copies the link. A second user, signed out, opens it → `Log in` page → signs up via the `Sign up` link (the `next` survives the switch between login and signup) → lands on the invite page → `Join team` → on the team page. Then the owner's settings list the second user as `member`. Opening the same link again as a third user shows `This invite was already used.`

- [ ] **Step 2: Run and see failure** (`npm run test:e2e -- invites`).

- [ ] **Step 3: Implement** `InvitePage` and carry `next` across the login ↔ signup links.

- [ ] **Step 4: Run tests.** Expected: PASS.

- [ ] **Step 5: Commit** `feat(web): invite acceptance page`.

---

### Task 8: Boards list and board view with drag-and-drop

**Files:**
- Create: `web/src/boards/api.ts`, `BoardPage.tsx`, `ColumnView.tsx`, `CardTile.tsx`, `web/e2e/board.spec.ts`
- Modify: `web/src/teams/TeamPage.tsx` (boards list)

**Interfaces:**
- Consumes: `positionForDrop`, `expectRows`, `can`, `useMyRole`, `useMembers`.
- Produces (query keys `['boards', teamId]`, `['board', boardId]`, `['columns', boardId]`, `['cards', boardId]`):
  - `useBoards(teamId)`, `useBoard(boardId)` → `{ id, team_id, name, is_public }`.
  - `useColumns(boardId)` → `{ id, name, position }[]` sorted by position. `useCards(boardId)` → `{ id, column_id, title, description, position, assignee_id, created_by, updated_at }[]`.
  - `createBoard(teamId, name): Promise<string>`: inserts the board (`.select('id')`; this works only because Task 1 split `boards_select`), then inserts the default columns `To do`, `In progress`, `Done` at positions 1, 2, 3 in one insert. (The two steps aren't atomic. That's acceptable: a member can add the missing columns again.)
  - `renameBoard` (owner or member, spec §8.2), `deleteBoard` (owner only), `createColumn(boardId, name)` (position = last + 1), `renameColumn`, `deleteColumn` (owner only), `createCard(boardId, columnId, title)` (position = last + 1 in that column, `created_by` left to its default), `moveCard(cardId, columnId, position)`.
  - `moveCard` is optimistic: `onMutate` patches `['cards', boardId]`, and `onError` rolls back and shows `describeError`. A drop that leaves column and index unchanged sends no request.
- UI copy: team page heading `Boards`, button `New board` → field `Board name` + `Create`; each board is a link with its name. Board page: heading = board name; each column is a `region` with `aria-label` = column name; button `Add column` (field `Column name`); per column `Add card` (field `Card title` + `Add`); column menu `Rename column` / `Delete column`; cards are buttons with the card title as accessible name. Viewers see no add/edit controls.
- Drag-and-drop: dnd-kit `PointerSensor` with `activationConstraint: { distance: 5 }` plus `KeyboardSensor`, and cross-column sortable lists.

- [ ] **Step 1: Write the failing E2E** `board.spec.ts`: (1) the owner creates a team and `New board` `Sprint` → three regions `To do`, `In progress`, `Done`; (2) `Add card` `First` and `Second` in `To do` → order First, Second; (3) drag `Second` into `In progress` with `page.mouse` (down on the card, `move` in 10 steps to the region's centre, up) → after `page.reload()` `Second` is inside region `In progress`; (4) drag `First` below another card within a column → the order persists after reload; (5) `Add column` `Review` → appears last; (6) a viewer (added with the `inviteAndJoin` helper from Task 7, role `viewer`, in a second context) sees no `Add card` button; (7) the owner uses board menu `Rename board` → `Sprint 2` shows as heading, then `Delete board` (confirm) → back on the team page without `Sprint 2`. The `is_public` toggle is **not** in this plan (Plan 3, public boards).

- [ ] **Step 2: Run and see failure** (`npm run test:e2e -- board`).

- [ ] **Step 3: Implement** the pages and DnD. Card clicks set `?card={id}` (the dialog arrives in Task 9).

- [ ] **Step 4: Run tests** `npm run test:e2e -- board && npm run test:unit`. Expected: PASS.

- [ ] **Step 5: Commit** `feat(web): boards, columns and drag-and-drop cards`.

---

### Task 9: Card detail dialog and comments

**Files:**
- Create: `web/src/cards/api.ts`, `CardDialog.tsx`, `Comments.tsx`, `web/e2e/card.spec.ts`

**Interfaces:**
- Consumes: `useCards`, `useColumns`, `useMembers`, `moveCard`, `expectRows`, `can`.
- Produces:
  - `updateCard(cardId, patch: Partial<{ title: string; description: string; assignee_id: string | null }>)`, `deleteCard(cardId)`. Changing the column through the `Column` select does **not** go through `updateCard` (that would keep the old `position` and collide with cards in the target column): it calls `moveCard(cardId, targetColumnId, positionForDrop(targetSiblings, targetSiblings.length))`, i.e. the card goes to the end of the target column.
  - `useComments(cardId)` → `{ id, author_id, body, created_at }[]` (query key `['comments', cardId]`); `addComment(cardId, body)`, `editComment(id, body)`, `deleteComment(id)`.
- UI copy: a `dialog` with the card title as accessible name; fields `Title`, `Description`, `Assignee` (select listing team members' display names plus `Unassigned`), `Column` (select, the accessible alternative to dragging); buttons `Save`, `Delete card` (confirm), `Close`. Comments section `Comments`: textarea `Add a comment` + `Comment`, and per own comment `Edit` / `Delete`. Owners see `Delete` on every comment. Author names come from `useMembers`; former members show as `Former member`.

- [ ] **Step 1: Write the failing E2E** `card.spec.ts`: (1) open a card, change `Title` and `Description`, `Save` → the tile shows the new title after reload; (2) set `Assignee` to self → the tile shows the assignee's name; (3) change `Column` to `Done` → the card moves to region `Done`; (4) add a comment `Looks good` → visible with the author name; edit it to `Looks great`; delete it; (5) **role change mid-session** (Review Focus 3): user B is a `member` with the board open; the owner (context A) changes B's role to `viewer` in settings; B edits the title and clicks `Save` → an `alert` reads `Filtered out by RLS: you can't see or change this row.` (B's UI must still show `Save` at that point, so the test stays deterministic: the `['members', teamId]` / role queries use `staleTime: 5 * 60_000` and `refetchOnWindowFocus: false`, and B's dialog is open with the edit typed *before* the owner changes the role; switching Playwright contexts must not trigger a role refetch); (6) a member who didn't create the card sees no `Delete card`.

- [ ] **Step 2: Run and see failure** (`npm run test:e2e -- card`).

- [ ] **Step 3: Implement.** The dialog is controlled by the `card` search param. Writes use `.select()` + `expectRows`. Invalidate `['cards', boardId]` / `['comments', cardId]` on success.

- [ ] **Step 4: Run tests.** Expected: PASS.

- [ ] **Step 5: Commit** `feat(web): card details, assignee and comments`.

---

### Task 10: Attachments

**Files:**
- Create: `web/src/lib/attachments.ts`, `web/src/lib/attachments.test.ts`, `web/src/cards/Attachments.tsx`, `web/e2e/attachments.spec.ts`, `web/e2e/fixtures/note.txt` (small text file)

**Interfaces:**
- Consumes: bucket `card-attachments` rules from Plan 1 (1 MB, MIME list, canonical path, no update policy), `can`.
- Produces:
  - `ATTACHMENT_MAX_BYTES = 1048576`; `ATTACHMENT_MIME_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'application/pdf', 'text/plain']`.
  - `sanitizeFileName(name: string): string`: keeps the basename after the last `/` or `\`, NFKD-normalizes and strips diacritics, replaces each run of characters outside `[A-Za-z0-9._-]` with `_`, strips leading dots, truncates to 100 characters (keeping the extension when it is ≤ 10 chars), and falls back to `file` if empty.
  - `attachmentPath(teamId: string, cardId: string, fileName: string, now: number): string` → `${teamId}/${cardId}/${now}-${sanitizeFileName(fileName)}`.
  - `attachmentDisplayName(objectName: string): string`: strips the `{digits}-` prefix.
  - `validateAttachment(file: { size: number; type: string }): string | null` → `'File is larger than 1 MB.'` / `'This file type is not allowed.'` / `null`.
  - `useAttachments(teamId, cardId)` → `{ name, displayName, size, uploaderId }[]` via `storage.from('card-attachments').list(\`${teamId}/${cardId}\`)` (`uploaderId` from `owner_id`, if the list response exposes it; otherwise Delete is shown to owners only, and that choice gets a comment). `uploadAttachment` uses `upsert: false`, `downloadUrl(name)` uses `createSignedUrl(path, 60)`, and `deleteAttachment(name)` uses `remove([path])` and treats an empty result as `RlsError('filtered')`.
- UI copy: section `Attachments`, file input labelled `Attach file`, rows with a link (the display name, opens the signed URL in a new tab) and `Delete`.

- [ ] **Step 1: Write the failing unit tests** `attachments.test.ts`:

```ts
expect(sanitizeFileName('my report (final).pdf')).toBe('my_report_final_.pdf');
expect(sanitizeFileName('../../etc/passwd')).toBe('passwd');
expect(sanitizeFileName('C:\\Users\\x\\photo.png')).toBe('photo.png');
expect(sanitizeFileName('Звіт.txt')).toBe('_.txt');
expect(sanitizeFileName('café.png')).toBe('cafe.png');
expect(sanitizeFileName('.hidden')).toBe('hidden');
expect(sanitizeFileName('')).toBe('file');
expect(sanitizeFileName('a'.repeat(300) + '.png')).toHaveLength(100);
expect(sanitizeFileName('a'.repeat(300) + '.png').endsWith('.png')).toBe(true);
expect(attachmentPath(T, C, 'a b.png', 1700000000000)).toBe(`${T}/${C}/1700000000000-a_b.png`);
expect(attachmentPath(T, C, 'x/y.png', 1).split('/')).toHaveLength(3);
expect(attachmentDisplayName('1700000000000-a_b.png')).toBe('a_b.png');
expect(validateAttachment({ size: 1048577, type: 'image/png' })).toBe('File is larger than 1 MB.');
expect(validateAttachment({ size: 10, type: 'application/zip' })).toBe('This file type is not allowed.');
expect(validateAttachment({ size: 1048576, type: 'text/plain' })).toBeNull();
```
  E2E `attachments.spec.ts`: the owner attaches `note.txt` → it's listed as `note.txt`; the link opens a URL containing `token=`; `Delete` removes it; a viewer sees the list but no `Attach file`.

- [ ] **Step 2: Run and see failure** (`npm run test:unit -- attachments`, `npm run test:e2e -- attachments`).

- [ ] **Step 3: Implement** `attachments.ts` and `Attachments.tsx`. Validate before upload and show the message in `ErrorBanner`.

- [ ] **Step 4: Run tests.** Expected: PASS.

- [ ] **Step 5: Commit** `feat(web): card attachments with client-side validation`.

---

### Task 11: Realtime and activity feed

**Files:**
- Create: `supabase/migrations/20261214001000_realtime.sql`, `supabase/tests/database/110-realtime.test.sql`, `web/src/lib/activity.ts`, `web/src/lib/activity.test.ts`, `web/src/boards/useBoardRealtime.ts`, `web/src/boards/ActivityFeed.tsx`, `web/tests/integration/realtime.test.ts`, `web/e2e/realtime.spec.ts`
- Modify: `web/src/boards/BoardPage.tsx`

**Interfaces:**
- Consumes: query keys from Tasks 8–9, `activity_log` + `activity_log_board_id_created_at_idx` (Task 1), integration helpers (Task 4).
- Produces:
  - Publication `supabase_realtime` includes `public.cards`, `public.columns`, `public.card_comments`, `public.activity_log` (`alter publication supabase_realtime add table ...`, idempotent through a `do` block that checks `pg_publication_tables`).
  - `useBoardRealtime(boardId: string): void`: one channel `board:{boardId}` with `postgres_changes` on `cards` (`INSERT`, `UPDATE`, filter `board_id=eq.{boardId}`), `columns` (same), `activity_log` (`INSERT`, same filter) and `card_comments` (`INSERT`, `UPDATE`, no filter; ignored unless `card_id` is in the cached cards). Each event invalidates the matching query keys (debounced 200 ms). **Deletes are not subscribed** (Realtime can't filter or RLS-check DELETE events and would leak row ids to other tenants). They are picked up from `activity_log` inserts whose action ends in `.delete`: `cards.delete` / `columns.delete` invalidate `['cards', boardId]` and `['columns', boardId]`, and any `card_comments.*` entry invalidates the whole `['comments']` prefix. A specific `['comments', cardId]` can't be worked out, because `log_activity` stores only `{id, body}` for comments (`20261214000600_activity_log.sql:30`), with no `card_id`. Only the open card's comments query is active, so the prefix invalidation costs at most one refetch.
  - `useActivity(boardId)` → the latest 50 entries `{ id, actor_id, action, details, succeeded, created_at }`, newest first, filtered by `board_id`. Team-level events (`team_members.*`, whose `board_id` is null in `log_activity`) therefore don't appear in the board feed; that's accepted for this plan and noted in a comment. `describeActivity` still handles `team_members.insert` so Plan 3 can reuse it for a team-level feed.
  - `describeActivity(entry: { action: string; details: Record<string, unknown>; succeeded: boolean }, actorName: string, columnName: (id: string) => string | undefined): string`.
- UI copy: aside `Activity` containing a list of sentences and relative times.

- [ ] **Step 1: Write the failing tests**
  - `110-realtime.test.sql`: `select set_eq($$ select tablename::text from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' $$, array['cards','columns','card_comments','activity_log']);`
  - `activity.test.ts`:

```ts
expect(describeActivity({ action: 'cards.insert', details: { title: 'Ship it' }, succeeded: true }, 'Alice', col))
  .toBe('Alice created card "Ship it"');
expect(describeActivity({ action: 'cards.move', details: { title: 'Ship it', from_column: 'c1', to_column: 'c2' }, succeeded: true }, 'Bob', col))
  .toBe('Bob moved "Ship it" from To do to Done');
expect(describeActivity({ action: 'cards.update', details: { title: 'Ship it' }, succeeded: true }, 'Bob', col)).toBe('Bob edited card "Ship it"');
expect(describeActivity({ action: 'cards.delete', details: { title: 'Ship it' }, succeeded: true }, 'Bob', col)).toBe('Bob deleted card "Ship it"');
expect(describeActivity({ action: 'columns.insert', details: { name: 'QA' }, succeeded: true }, 'Bob', col)).toBe('Bob added column "QA"');
expect(describeActivity({ action: 'card_comments.insert', details: { body: 'Nice' }, succeeded: true }, 'Bob', col)).toBe('Bob commented: "Nice"');
expect(describeActivity({ action: 'team_members.insert', details: { role: 'viewer' }, succeeded: true }, 'Olena', col)).toBe('Olena joined the team as viewer');
expect(describeActivity({ action: 'cards.move', details: {}, succeeded: false }, 'Olena', col)).toBe('Olena tried to cards.move — denied by RLS');
expect(describeActivity({ action: 'something.new', details: {}, succeeded: true }, 'Bob', col)).toBe('Bob: something.new');
// a moved-from column that no longer exists
expect(describeActivity({ action: 'cards.move', details: { title: 'X', from_column: 'gone', to_column: 'c2' }, succeeded: true }, 'Bob', col))
  .toBe('Bob moved "X" from a deleted column to Done');
```
  - `realtime.test.ts` (Node, real stack): alice owns a team with a board, bob is a member (direct insert by alice), eve is an outsider who also subscribes with the filter `board_id=eq.{aliceBoard}`. Both subscribe and wait for `SUBSCRIBED`. Alice inserts a card. Within 5 s bob receives a `cards` INSERT with that title *and* an `activity_log` INSERT; after the same 5 s eve has received **zero** events. Then alice deletes the card, and bob receives an `activity_log` INSERT with action `cards.delete`.
  - `realtime.spec.ts`: two contexts (owner + member) on the same board. The owner adds a card `Live` → it appears for the member without reload. The member drags it to `Done` → the owner sees it move, and the `Activity` aside shows `moved "Live" from To do to Done`.

- [ ] **Step 2: Run and see failure** (`supabase db reset && supabase test db`, `npm run test:unit -- activity`, `npm run test:integration -- realtime`, `npm run test:e2e -- realtime`).

- [ ] **Step 3: Implement** the migration, `activity.ts`, `useBoardRealtime`, `ActivityFeed` (actor names from `useMembers`; `null` actor → `System`; unknown actor → `Former member`), and wire both into `BoardPage`. Unsubscribe on unmount and board change.

- [ ] **Step 4: Run the whole suite**
  Run: `supabase db reset && supabase test db && cd web && npm run lint && npm run typecheck && npm run test:unit && npm run test:integration && npm run test:e2e`. Expected: all pass.

- [ ] **Step 5: Commit** `feat: realtime board updates and activity feed`.

---

## Plan 1 deferred items: where they go

| Deferred item (source) | Decision |
|---|---|
| F6: default privileges don't strip PUBLIC execute (Ruling 12) | **Task 1** |
| End-user `INSERT ... RETURNING` on teams fails (Ruling 2) | **Task 2** `create_team` + Global Constraint |
| `accept-invite` must not trust client invite columns (PR #1, Task 3 minor) | **Task 1** column grants + **Task 4** reads only `token` |
| Anon profile reads must list columns (PR #1) | Global Constraint; applies from Plan 3's public page |
| Storage has no update policy (Task 6 note) | Global Constraint + **Task 10** (`upsert: false`, delete + upload) |
| Storage insert doesn't bind `owner_id = auth.uid()` (Task 6 minor) | Ruled safe in **Task 1** (comment): the Storage API sets `owner_id` from the JWT and `storage` isn't exposed via PostgREST |
| Uploader delete branch has no membership check (Task 6 minor) | **Task 1** recreates `card_attachments_delete` with a membership check + pgTAP case |
| `boards_select` breaks member `INSERT ... RETURNING` (found in Plan 2 review) | **Task 1** splits it into `boards_select_public` / `boards_select_member` |
| Last-owner race between co-owners (Task 3 minor) | **Task 1** row lock (no concurrency test, documented in the code) |
| Missing `activity_log (board_id, created_at desc)` index (final review) | **Task 1** |
| `activity_log` default grants, TRUNCATE; anon INSERT/REFERENCES on profiles (Task 7 minor, final) | **Task 1** |
| `team_members` full UPDATE (Task 3 minor) | Already fixed in Plan 1 (update(role) only) |
| CI: push trigger double runs, concurrency (Task 9 minor) | **Task 1** + `web.yml` |
| CI: pin CLI, timeout (final) | Already fixed in 54fea70 |
| Demo guard fires before RLS on demo-team inserts (final) | Plan 3 ("Try forbidden actions" must explain `demo_guard:`) |
| Test 050 global counts break with a public demo board | Plan 3 |
| Demo reset must delete storage via the Storage API; demo profile edits not reset | Plan 4 |
| Owner can add any user by UUID (Ruling 5) | Plan 5 README trade-off |
| Realtime DELETE events can't be RLS-filtered (new, Task 11) | Plan 5 README note; avoided by design in Task 11 |
| User deletion blocked by FKs without `ON DELETE` (final) | Stays deferred: no account deletion in scope; decide when one is added |
| Per-row helper calls in select policies (performance) | Stays deferred: revisit only if the board view gets slow |
| Test-schema-only minors (`tests.*` grants, `make_acme` security definer, 080 coverage gaps, guard old/new branch) | Stays deferred: test-only, no user impact |
| `set_updated_at` is `security definer` without needing it (Plan 1 minor) | Stays deferred: harmless (`search_path = ''`, touches only `new`); drop the definer when the function is next changed |
| Unneeded `execute` grant on `private.board_team` to `authenticated` (Plan 1 minor) | Stays deferred: `private` isn't API-exposed, so no data exposure; clean up with the next migration that touches it |
| `private.try_uuid` subtransaction cost per call (Plan 1 minor) | Stays deferred: used only in Storage policies (`20261214000500_storage.sql`); revisit with the select-policy performance item |
| Test coverage gaps in 010 / 040 / 070 (Plan 1 Task 2/5/7 minors: `kind` from app_metadata, comment `card_id` immutability, demoted author edit, viewer comment update/delete, `log_denied_attempt` on a nonexistent board, length-check ordering) | Stays deferred: test-only gaps, no known bug. Exception: "end-user delete on `activity_log`" is now covered by 090's privilege assertions |
| Test coverage gaps in 020 / 030 / 050 / 060 (Plan 1 Task 3/4/5/6 minors in `progress.md`) | Stays deferred: test-only gaps, no known bug |
