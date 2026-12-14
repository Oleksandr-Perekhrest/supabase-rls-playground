# Plan 3 — Demo Experience Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let any visitor experience RLS without signing up. This plan adds a landing page with one-click demo logins (Edge Function `demo-login`), a demo session per browser tab, an RLS demo panel with a "Try forbidden actions" toggle that sends real requests and explains what RLS did, and read-only public boards for logged-out visitors.

**Architecture:** Security stays in Postgres. The new frontend pieces only observe and explain. Every mutation carries TanStack Query `meta` naming its `Action`. A global `MutationCache` turns each result into an `Attempt` (allowed / rejected / filtered / guard / error) for the panel, and it logs RLS denials through the existing `log_denied_attempt` RPC. "Likely policy" text comes from a JSON file generated from `pg_policy` (names, SQL, `comment on policy`), the same source Plan 5's README table will use. Demo sessions live in `sessionStorage` under a per-tab `storageKey`. The key is fixed when the Supabase client is created, so a demo login hands tokens over through `sessionStorage` and reloads the page.

**Tech Stack:** unchanged from Plan 2 (Supabase CLI 3.6.0, Postgres 17, Deno 2 Edge Runtime, Node 24, React 19, React Router 8, TanStack Query v5, Tailwind v4, oxlint, TypeScript 7, Vitest, Playwright/Chromium).

**Spec:** `docs/superpowers/specs/2026-12-14-team-kanban-rls-playground-design.md`. This plan implements §4 (anti-goal: demo hijack), §7.1, §7.3, §7.4, §8.4, the frontend half of §8.2 "Activity log writes", and §8.12 (demo-login tests, frontend demo/forbidden tests).

**Inputs from Plan 2:** `web/src/lib/rls.ts` (`RlsError`, `expectRows`, `expectRpc`, `describeError`), `web/src/lib/permissions.ts` (`can`, `Action`), `web/src/lib/activity.ts` (`describeActivity`), `useMyRole`/`useMembers` (`web/src/teams/api.ts`), `useBoard`/`useColumns`/`useCards`/`useActivity` (`web/src/boards/api.ts`), `useComments` (`web/src/cards/api.ts`), the test helpers in `web/tests/integration/helpers.ts` and `web/e2e/helpers.ts`, and the seeded demo users in `supabase/seed.sql` (`{alice,bob,victor,eve,dan,olena}@demo.local`, password `local-dev-password`, `app_metadata.kind` = `demo`/`ghost`, `app_metadata.demo_key`).

**Project roadmap:** 1 Database & RLS (done) · 2 Frontend core + `accept-invite` (done) · **3 Demo experience (this plan)** · 4 Ghosts + daily reset · 5 AWS, deploy, README.

## Global Constraints

- Everything in the repo (code, comments, UI copy, commit messages, docs) is in **English**.
- `web/src` uses only the anon key. `demo-login` uses **only** the anon key too: it signs in with a password and needs no service role. CI's `SERVICE_ROLE` grep on `web/src` stays.
- Demo passwords never appear in `web/` (the bundle or the tests' source). `demo-login` reads `DEMO_PASSWORD` from its env. Locally that is the dev-only `local-dev-password` (already public in `supabase/seed.sql` and the README).
- Demo login is allowed only for `alice`, `bob`, `victor`, `eve`. Ghosts (`dan`, `olena`) are never offered (Plan 4 signs them in server-side). The demo account email is `{key}@demo.local`. Plan 4's reset must provision hosted accounts with the same emails and `DEMO_PASSWORD`.
- Demo/ghost credentials (email, password, phone) can't be changed through GoTrue (Task 1 trigger). Plan 4 must therefore restore credentials with SQL (security definer, runs as `postgres`), **not** with `auth.admin.updateUserById`. That call runs as `supabase_auth_admin` and is blocked.
- The frontend holds no security logic (unchanged). "Try forbidden actions" only stops hiding buttons. Every outcome shown comes from the real response.
- Every mutation that targets rows keeps Plan 2's contract (`.select(...)` + `expectRows`) and now also sets `meta: { action: Action, boardId?: string, details?: Record<string, unknown> }`.
- Error contract additions: the client classifies an error as a guard **by message prefix, whatever its code**. Prefixes: `demo_guard:`, `last_owner:`, `board_visibility:` (the latter has code `42501`). The credential lock raises `P0001` `demo_guard: demo account credentials are locked`. The demo visibility lock raises `P0001` `demo_guard: board visibility is locked in the shared demo`.
- `profiles` is always selected with explicit columns `id, display_name, avatar_url` (anon has column grants only).
- Code never looks a team or board up by name. The public demo board is found with `rpc('demo_public_board_id')`.
- Migrations merged before are never edited. The new migration is `20261214001100_demo_experience.sql`. After it, run `supabase db reset`, then `npm run gen:types` and `npm run gen:policies` (CI diffs both).
- E2E tests that use the seeded demo users share one demo world across runs and specs. They must create their own data with unique titles (`randomUUID().slice(0, 8)`), never assume seeded counts or positions, and never delete seeded rows. The only exceptions are the read-only public-board checks of Task 7.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **A visitor tries to hijack a demo account.** As Alice they call `supabase.auth.updateUser({ password })` or `({ email })` from the browser console. Expected: an error, and the next visitor's "Log in as Alice" still works. Tested in Task 2 (integration, real GoTrue).
2. **Two demo users in two tabs of the same browser.** Logging in as Eve in tab B must not switch tab A (Alice), even after reloading tab A. Logging out in tab B must not log out tab A or a regular user's `localStorage` session. Tested in Task 4 (E2E, one context, two pages).
3. **A forbidden action is "silently filtered".** A viewer edits a card title with "Try forbidden actions" on. Expected: the panel says *filtered* (0 rows), the UI doesn't show the edit as saved, and the feed shows "Victor tried to edit a card — denied by RLS". Never a success toast. Tested in Task 6 (E2E) and Task 5 (`explainAttempt` unit).
4. **The demo guard answers before RLS.** On Acme, Bob tries "Create invite". The response is `demo_guard:`, not `42501`. Expected: the panel names the demo guard as "not RLS" and still shows the RLS policy that would decide on his own team (`team_invites_insert`). Tested in Task 5 (unit) and Task 6 (E2E).
5. **A logged-out visitor opens a public link to a board that was made private, or to a random id.** Expected: "This board is not public, or it does not exist.", with no crash and no leak of team data. Anon never requests `team_members`, `activity_log` or Storage. Tested in Task 7 (E2E + a network-request assertion).

---

## File Structure

```
supabase/
  config.jsonc                                   (modify) functions.demo-login, edge_runtime.secrets.DEMO_PASSWORD, secure_password_change
  migrations/20261214001100_demo_experience.sql   credential lock, seed v2 (Public Roadmap), demo_public_board_id()
  functions/demo-login/index.ts, deno.json
  tests/database/050-public-boards.test.sql      (modify) scope global counts to the test board
  tests/database/120-demo-experience.test.sql
scripts/gen-policies.sh                          writes web/src/lib/policies.generated.json from pg_policy
.github/workflows/web.yml                        (modify) policies diff check
web/
  package.json                                   (modify) "gen:policies"
  src/lib/policies.generated.json                generated, never hand-edited
  src/lib/policies.ts                            PolicyInfo, ACTION_TARGET, likelyPolicies
  src/lib/permissions.ts                         (modify) + 'card.move'
  src/lib/rls.ts                                 (modify) guard by prefix first, fromStorageError
  src/lib/activity.ts                            (modify) denied-action phrases
  src/lib/supabase.ts                            (modify) auth storage from demo/storage.ts
  src/demo/storage.ts                            pure: tab keys, authStorageOptions, isDemoTab, leaveDemoTab
  src/demo/users.ts                              DEMO_USERS
  src/demo/session.ts                            startDemoSession, consumeDemoHandoff, isDemoUser
  src/demo/explain.ts                            pure: explainAttempt, GUARDS, OUTCOME_TEXT
  src/demo/attempts.ts                           external store: recordAttempt, useLastAttempt
  src/demo/capabilities.ts                       pure: capabilityRows, ACTION_LABELS
  src/demo/prefs.ts                              useForbiddenMode, usePanelPinned, useShowAction
  src/demo/attemptResult.ts                      pure: handleMutationResult, AttemptMeta
  src/demo/mutationCache.ts                      createMutationCache + Register mutationMeta typing
  src/demo/useCurrentTeamId.ts
  src/demo/RlsPanel.tsx
  src/landing/LandingPage.tsx
  src/public/api.ts, src/public/PublicBoardPage.tsx
  (modify) main.tsx, App.tsx, auth/AuthProvider.tsx, auth/AppLayout.tsx, auth/ProfileMenu.tsx,
           boards/BoardPage.tsx, boards/ColumnView.tsx, boards/CardTile.tsx, boards/api.ts,
           cards/CardDialog.tsx, cards/Comments.tsx, cards/Attachments.tsx, cards/attachmentsApi.ts,
           teams/TeamPage.tsx, teams/TeamSettingsPage.tsx, teams/TeamsPage.tsx, teams/api.ts
  src/**/*.test.ts                               unit tests, colocated
  tests/integration/demo-login.test.ts
  e2e/demo.ts (helpers), landing.spec.ts, demo-tabs.spec.ts, forbidden.spec.ts, public-board.spec.ts
```

Routes after this plan: `/` landing (for everyone; signed-in users also see "Open my teams") · `/public/boards/:boardId` (no auth, `?card=` opens a read-only card) · all Plan 2 routes unchanged.

---

### Task 1: Database: credential lock, public demo board, `demo_public_board_id`

**Files:**
- Create: `supabase/migrations/20261214001100_demo_experience.sql`, `supabase/tests/database/120-demo-experience.test.sql`
- Modify: `supabase/tests/database/050-public-boards.test.sql`, `supabase/tests/database/030-boards-cards.test.sql`, `supabase/config.jsonc`, `web/src/lib/database.types.ts` (regenerated)

**Interfaces:**
- Produces: trigger `lock_demo_credentials` (`before update on auth.users`, function `private.lock_demo_credentials()`, **security invoker**, `search_path = ''`). It raises `P0001` `demo_guard: demo account credentials are locked` when `current_user = 'supabase_auth_admin'`, `old.raw_app_meta_data->>'kind' in ('demo','ghost')`, and any of `email`, `encrypted_password`, `phone`, `email_change`, `phone_change` is distinct from old. Every other update (e.g. `last_sign_in_at`) and every update by other roles passes.
- Produces: `private.seed_demo_data()` replaced by `create or replace`. The body is the 0700 version verbatim plus a second Acme board: `Public Roadmap`, `is_public = true`, columns `Planned` (1), `Building` (2), `Shipped` (3), cards `Dark mode` (Planned, assignee bob), `Calendar view` (Planned), `Mobile app` (Building, assignee dan), `Public boards` (Shipped, assignee alice), all `created_by` alice, with descriptions: `Dark mode` → `Follow the system setting by default.`, `Calendar view` → `Show cards with due dates on a monthly calendar.`, `Mobile app` → `Read-only first, editing later.`, `Public boards` → `Share a read-only link with anyone.`. Comments:
  - Alice on `Public boards`: `Anyone with the link can read this board, even without an account.`
  - Bob on `Public boards`: `Logged-out visitors see names and comments, but not attachments or the activity feed.`
  - Bob on `Dark mode`: `Most requested feature this month.`
  - Dan on `Mobile app`: `First screens are in review.`

  `Product Launch` stays private.
- Produces: `public.demo_public_board_id() returns uuid`, `language sql stable security definer set search_path = ''`. It returns the first board with `is_public` on a team with `is_demo`, `order by created_at, id`, or null. The `id` tie-break is needed because seeded boards share one transaction's `created_at`. Execute is granted to `anon, authenticated` (F6 default privileges strip it otherwise).
- Produces: trigger `boards_lock_demo_visibility` (`before update of is_public on public.boards`, function `private.demo_guard_board_visibility()`, security definer, `search_path = ''`). For end users (`auth.uid()` not null), changing `is_public` on a board of an `is_demo` team raises `P0001` `demo_guard: board visibility is locked in the shared demo`. This keeps Public Roadmap public and Product Launch private, the "skeleton" of spec §8.6. The name sorts after `boards_guard_visibility`, and BEFORE triggers fire in name order, so a demo **member** still gets `board_visibility:` (42501) first. Only the demo owner reaches the demo guard.

- [ ] **Step 1: Write the failing test** `120-demo-experience.test.sql` (same begin / `plan(n)` / `finish()` / rollback shape as 090; `n` = the number of assertions below). The `::name` cast is required: with three untyped literals pgTAP picks the `(table, trigger, description)` overload and reports `not ok` even for an existing trigger (checked locally).

```sql
select has_trigger('auth', 'users', 'lock_demo_credentials'::name, 'demo credential lock exists');
select has_trigger('public', 'boards', 'boards_lock_demo_visibility'::name, 'demo visibility lock exists');
select ok(exists(select 1 from boards where name = 'Public Roadmap' and is_public), 'seeded Public Roadmap is public');
select ok(exists(select 1 from boards where name = 'Product Launch' and not is_public), 'Product Launch stays private');
select is((select count(*)::int from columns c join boards b on b.id = c.board_id where b.name = 'Public Roadmap'), 3);
select is(public.demo_public_board_id(), (select id from boards where name = 'Public Roadmap'));
select ok(has_function_privilege('anon', 'public.demo_public_board_id()', 'execute'));
select ok(has_function_privilege('authenticated', 'public.demo_public_board_id()', 'execute'));
-- postgres (cron/reset path) may still change demo credentials
select lives_ok($$ update auth.users set encrypted_password = extensions.crypt('x', extensions.gen_salt('bf'))
  where raw_app_meta_data->>'demo_key' = 'alice' $$, 'postgres can restore demo credentials');
-- anon sees the seeded public board through RLS
select tests.authenticate_as_anon();
select is((select count(*)::int from boards where name = 'Public Roadmap'), 1);
select tests.clear_authentication();
-- seeded (demo) users: tests.authenticate_as only knows @test.local users, so set the claims directly
select set_config('request.jwt.claims', jsonb_build_object('sub', (select id from profiles where demo_key = 'eve'), 'role', 'authenticated')::text, true);
set local role authenticated;
select is((select count(*)::int from boards where name = 'Product Launch'), 0, 'Eve does not see Product Launch');
reset role;
select set_config('request.jwt.claims', jsonb_build_object('sub', (select id from profiles where demo_key = 'alice'), 'role', 'authenticated')::text, true);
set local role authenticated;
select throws_ok($$ update boards set is_public = false where name = 'Public Roadmap' $$, 'P0001',
  'demo_guard: board visibility is locked in the shared demo', 'demo owner cannot unpublish the demo board');
select lives_ok($$ update boards set name = name where name = 'Public Roadmap' $$, 'demo owner can still rename');
reset role;
select set_config('request.jwt.claims', jsonb_build_object('sub', (select id from profiles where demo_key = 'bob'), 'role', 'authenticated')::text, true);
set local role authenticated;
select throws_ok($$ update boards set is_public = true where name = 'Product Launch' $$, '42501', null,
  'demo member hits board_visibility first');
reset role;
select set_config('request.jwt.claims', '', true);
update boards set is_public = false where name = 'Public Roadmap';  -- as postgres: the guard ignores a null auth.uid()
select is(public.demo_public_board_id(), null::uuid, 'null when no demo board is public');
```
  The GoTrue path (`supabase_auth_admin`) can't be tested here: `postgres` can't `set role supabase_auth_admin` (checked locally). Task 2 covers it end to end.
  The seeded public board adds anon-visible rows, so scope every anon count to the test fixture:
  - `050-public-boards.test.sql`, lines 16–19 and 31: add `where id = current_setting('t.board')::uuid` for `boards`, and `where board_id = current_setting('t.board')::uuid` (or a card-id filter for comments) for the others. Line 34: add `where card_id = current_setting('t.card')::uuid`.
  - `030-boards-cards.test.sql:99` (`count(*) from cards where title <> ''`): add `and board_id = <that test's board id>`, using the same `t.*` setting pattern or `tests.id_of`.
  - Then run `grep -n "count(\*)" supabase/tests/database/*.sql`, and scope any other count that runs after `authenticate_as_anon()` and isn't already filtered by a test-only id or name.

- [ ] **Step 2: Run and see it fail**
  Run: `supabase test db`. Expected: 120 fails (no trigger, no function), and 050 still passes.

- [ ] **Step 3: Write the migration** with the three pieces above. Comment the lock trigger (why `current_user` and not `auth.uid()`; that Plan 4 restores through SQL) and the new RPC. Set `auth.email.secure_password_change` to `true` in `supabase/config.jsonc` (spec §8.4; defense in depth, the trigger is the real lock).

- [ ] **Step 4: Verify**
  Run: `supabase db reset && supabase test db && cd web && npm run gen:types && npm run typecheck`. Expected: all pass, and `database.types.ts` gains `demo_public_board_id`.

- [ ] **Step 5: Commit** `feat(db): lock demo credentials and demo board visibility, public demo board`.

---

### Task 2: Edge Function `demo-login`

**Files:**
- Create: `supabase/functions/demo-login/index.ts`, `supabase/functions/demo-login/deno.json` (same imports as `accept-invite`), `web/tests/integration/demo-login.test.ts`, `scripts/functions-env.sh` (mode 100755)
- Modify: `supabase/config.jsonc`, `web/tests/integration/helpers.ts`, `.github/workflows/web.yml` (run `./scripts/functions-env.sh` before `supabase start`), `README.md` (local-dev steps)

**Interfaces:**
- Produces HTTP: `POST {SUPABASE_URL}/functions/v1/demo-login`, body `{ "user": "alice" | "bob" | "victor" | "eve" }`, header `apikey: <anon>` (`verify_jwt: false`: landing visitors have no session).
  - `200 { access_token: string, refresh_token: string }`
  - `400 { error: 'bad_request' }`: body isn't JSON, or `user` is not one of the four keys (this includes `dan`, `olena` and `alice@demo.local`)
  - `405 { error: 'method_not_allowed' }`, and `OPTIONS` → `204` with the same CORS headers as `accept-invite`
  - `502 { error: 'demo_login_failed' }`: sign-in failed (accounts not provisioned, wrong secret). Logs `console.error` without the password.
- The function uses `createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } }).auth.signInWithPassword({ email: \`${user}@demo.local\`, password: DEMO_PASSWORD })`. No service role.
- Config: `functions["demo-login"] = { enabled: true, verify_jwt: false, import_map: "./functions/demo-login/deno.json", entrypoint: "./functions/demo-login/index.ts" }`.
- Config: `edge_runtime.secrets = { "DEMO_PASSWORD": "env(DEMO_PASSWORD)" }`, **never a literal**. CLI 3.6's `supabase secrets set` also pushes `[edge_runtime.secrets]` to the hosted project, so a literal would ship `local-dev-password` (verified in the CLI help text).
- Local value: `supabase/functions/.env` (gitignored by `.env*`) holds `DEMO_PASSWORD=local-dev-password`. A new `scripts/functions-env.sh` writes it. It runs **before** `supabase start`, in the README local-dev steps and in `web.yml`. `local-env.sh` is unchanged, because it needs a running stack.
- Verified: the CLI merges `edge_runtime.secrets` and `functions/.env` into the edge container env on start.
- The function validates `user` with a `Set` allow-list (`new Set(['alice','bob','victor','eve']).has(user)`), never an object lookup. `constructor`/`__proto__` must give 400.
- A missing `DEMO_PASSWORD` env gives `502 { error: 'demo_login_failed' }` and a `console.error('missing env DEMO_PASSWORD')`.
- Produces (test helper): `invokeDemoLogin(user: unknown): Promise<{ status: number; body: unknown }>` in `helpers.ts`, shaped like `invokeAccept` (anon key only).

- [ ] **Step 1: Write the failing integration test** `demo-login.test.ts`:
  - warm-up in `beforeAll`: `invokeDemoLogin('nobody')` → 400.
  - `logs in as each demo user`: for each of `alice, bob, victor, eve`, status 200. Then `createClient(url, anonKey).auth.setSession(body)` succeeds, and `getUser()` returns email `${key}@demo.local` with `app_metadata.kind === 'demo'`.
  - `rejects ghosts and unknown users`: `'dan'`, `'olena'`, `'mallory'`, `''`, `42`, `'alice@demo.local'`, `'constructor'` → `{ status: 400, body: { error: 'bad_request' } }`.
  - `rejects non-POST`: GET → 405.
  - `demo credentials cannot be changed by the demo user` (Review Focus 1): with Alice's session, `updateUser({ password: 'hijacked-123' })` returns an error. `updateUser({ email: 'mallory@test.local' })` returns an error. Then `invokeDemoLogin('alice')` is still 200, and `admin.auth.admin.getUserById(aliceId)` shows the email still `alice@demo.local` and `new_email` empty.
  - `regular users can still change their password`: `createUser('Reg')` → `client.auth.updateUser({ password: 'new-password-1' })` → no error. This guards against the trigger catching everyone.
- [ ] **Step 2: Run and see it fail**: `cd web && npm run test:integration -- demo-login` → non-200 from the functions gateway.
- [ ] **Step 3: Implement** the function and config, then restart the stack (`supabase stop && supabase start`) so the config and secret load.
- [ ] **Step 4: Verify**: `npm run test:integration` (all integration tests). Expected: PASS.
- [ ] **Step 5: Commit** `feat(functions): demo-login Edge Function`.

---

### Task 3: Generated policy map and `likelyPolicies`

**Files:**
- Create: `scripts/gen-policies.sh`, `web/src/lib/policies.generated.json`, `web/src/lib/policies.ts`, `web/src/lib/policies.test.ts`
- Modify: `web/package.json` (`"gen:policies": "../scripts/gen-policies.sh"`), `web/src/lib/permissions.ts` (+ `'card.move'`), `web/src/lib/permissions.test.ts`, `.github/workflows/web.yml`

**Interfaces:**
- `scripts/gen-policies.sh` (mode 100755; `cd` to the repo root like `local-env.sh`, because npm runs it from `web/`): `docker exec -i supabase_db_supabase-rls-playground psql -U postgres -At -c "<query>"`, pretty-printed with `node -e` (2-space JSON, trailing newline) into `web/src/lib/policies.generated.json`. The query (verified locally, 34 rows) selects from `pg_policy` joined to `pg_class`/`pg_namespace` for schema `public`, plus schema `storage` where the policy name starts with `card_attachments`. Fields: `name`, `schema`, `table`, `command` (`polcmd` r/a/w/d/* → `select|insert|update|delete|all`), `roles` (sorted role names), `using` and `check` (`pg_get_expr`, may be null), `comment` (`obj_description(oid, 'pg_policy')`). Sort by schema, table, command, name. The script fails loudly if the container isn't running.
- CI (`web.yml` integration job, after "Generated types are up to date"): `./scripts/gen-policies.sh && git diff --exit-code web/src/lib/policies.generated.json`.
- `permissions.ts`: export a runtime `ACTIONS` array (`as const`) and derive `type Action = (typeof ACTIONS)[number]`. Add three actions:
  - `'card.move'`: same rule as `card.edit` (member+).
  - `'invites.revoke'`: owner.
  - `'members.remove'`: owner, or `ctx.isSelf === true`. Add `isSelf?: boolean` to `PermissionContext`; spec §8.2 lets anyone remove themselves.
  
  With these, the panel names the deciding policy for "Revoke" (`team_invites_delete`) and "Remove"/"Leave team" (`team_members_delete`), not the insert/update policy.
- `policies.ts`:

```ts
export type PolicyCommand = 'select' | 'insert' | 'update' | 'delete'
export interface PolicyInfo { name: string; schema: string; table: string; command: PolicyCommand | 'all'; roles: string[]; using: string | null; check: string | null; comment: string | null }
export const POLICIES: PolicyInfo[]                     // the JSON, typed
export const ACTION_TARGET: Record<Action, { schema: 'public' | 'storage'; table: string; command: PolicyCommand }>
export function likelyPolicies(action: Action): PolicyInfo[] // POLICIES matching the target's schema, table, command (or 'all')
```
  `ACTION_TARGET` values: team.rename→teams/update, team.delete→teams/delete, members.manage→team_members/update, members.remove→team_members/delete, invites.manage→team_invites/insert, invites.revoke→team_invites/delete, board.create→boards/insert, board.rename→boards/update, board.delete→boards/delete, board.publish→boards/update, column.create→columns/insert, column.edit→columns/update, column.delete→columns/delete, card.create→cards/insert, card.edit and card.move→cards/update, card.delete→cards/delete, comment.create→card_comments/insert, comment.edit→card_comments/update, comment.delete→card_comments/delete, attachment.read→storage objects/select, attachment.upload→storage objects/insert, attachment.delete→storage objects/delete.

- [ ] **Step 1: Write failing tests**:

```ts
expect(likelyPolicies('card.edit').map((p) => p.name)).toEqual(['cards_update'])
expect(likelyPolicies('invites.manage').map((p) => p.name)).toEqual(['team_invites_insert'])
expect(likelyPolicies('attachment.upload').map((p) => p.name)).toEqual(['card_attachments_insert'])
expect(likelyPolicies('board.delete')[0]!.comment).toBe('Only team owners can delete boards.')
// every action resolves to at least one policy: the map and the schema can't drift apart silently
for (const a of Object.keys(ACTION_TARGET) as Action[]) expect(likelyPolicies(a).length, a).toBeGreaterThan(0)
// permissions.test.ts
expect(can('member', 'card.move')).toBe(true); expect(can('viewer', 'card.move')).toBe(false)
expect(can('owner', 'invites.revoke')).toBe(true); expect(can('member', 'invites.revoke')).toBe(false)
expect(can('viewer', 'members.remove', { isSelf: true })).toBe(true); expect(can('member', 'members.remove')).toBe(false)
expect(likelyPolicies('members.remove').map((p) => p.name)).toEqual(['team_members_delete'])
```
- [ ] **Step 2: Run and see failure**: `npm run test:unit -- policies permissions`.
- [ ] **Step 3: Implement** the script, generate the JSON (`npm run gen:policies`), then `policies.ts` and the `card.move` rule.
- [ ] **Step 4: Verify**: `npm run lint && npm run typecheck && npm run test:unit`, and `npm run gen:policies && git diff --exit-code src/lib/policies.generated.json` (stable output). Expected: PASS, no diff.
- [ ] **Step 5: Commit** `feat(web): generated RLS policy map for the demo panel`.

---

### Task 4: Per-tab demo sessions and the landing page

**Files:**
- Create: `web/src/demo/storage.ts`, `web/src/demo/storage.test.ts`, `web/src/demo/users.ts`, `web/src/demo/session.ts`, `web/src/landing/LandingPage.tsx`, `web/src/public/api.ts`, `web/e2e/demo.ts`, `web/e2e/landing.spec.ts`, `web/e2e/demo-tabs.spec.ts`
- Modify: `web/src/lib/supabase.ts`, `web/src/main.tsx`, `web/src/App.tsx` (remove `Home`; `/` → `LandingPage`), `web/src/auth/AuthProvider.tsx`, `web/src/auth/ProfileMenu.tsx`

**Interfaces:**
- `demo/storage.ts` (pure, no `supabase.ts` import):

```ts
export const DEMO_TAB_KEY = 'demo-tab-id'
export const DEMO_HANDOFF_KEY = 'demo-handoff'
/** Auth options for createClient: a demo tab uses sessionStorage under its own storageKey
 *  (auth-js syncs tabs over BroadcastChannel(storageKey), so a shared key would leak sessions across tabs). */
export function authStorageOptions(session: Storage | null): { storage?: Storage; storageKey?: string }
  // tab id present → { storage: session, storageKey: `sb-demo-${id}` }; otherwise {} (defaults: localStorage)
export function isDemoTab(): boolean
export function leaveDemoTab(): void          // removes DEMO_TAB_KEY and DEMO_HANDOFF_KEY
```
- `demo/users.ts`: `export const DEMO_USERS = [{ key: 'alice', name: 'Alice', label: 'owner' }, { key: 'bob', name: 'Bob', label: 'member' }, { key: 'victor', name: 'Victor', label: 'viewer' }, { key: 'eve', name: 'Eve', label: 'outsider' }] as const`, `export type DemoUserKey = (typeof DEMO_USERS)[number]['key']`.
- `demo/session.ts`:
  - `startDemoSession(user: DemoUserKey): Promise<void>`: `fetch` `demo-login` with the anon key. On a non-200 response it throws `Error('Demo login is unavailable right now.')`. On success it writes `DEMO_TAB_KEY = crypto.randomUUID()` and `DEMO_HANDOFF_KEY = JSON.stringify(tokens)` to `sessionStorage`, then `window.location.assign('/teams')`.
  - `consumeDemoHandoff(): Promise<void>`: if a handoff is present, `supabase.auth.setSession(tokens)`, then remove the handoff. On failure, it calls `leaveDemoTab()` and `window.location.assign('/')`: the demo-keyed client must not stay in memory.
  - Before writing the new tab id, `startDemoSession` removes every `sessionStorage` key starting with `sb-demo-`, so switching demo users in one tab doesn't leave the previous session behind.
  - `isDemoUser(user: User | null): boolean`: `user?.app_metadata?.kind === 'demo'`.
- `supabase.ts`: spreads `authStorageOptions(typeof sessionStorage === 'undefined' ? null : sessionStorage)` into `auth`.
- `main.tsx`: `await consumeDemoHandoff()` before `createRoot(...).render`.
- `AuthProvider`: on `SIGNED_OUT` in a demo tab, call `leaveDemoTab()` and `window.location.assign('/')`. The reload brings the tab back to the shared `localStorage` session, if any. Regular tabs keep Plan 2 behaviour.
- `ProfileMenu` `Log out` calls `supabase.auth.signOut({ scope: 'local' })`. The supabase-js default is `global`, which would revoke every visitor's session for the shared demo user.
- `public/api.ts`: `useDemoPublicBoardId(): UseQueryResult<string | null>` (`rpc('demo_public_board_id')`).
- `LandingPage` copy (exact): heading `Team Kanban`, pitch `A team Kanban board that demonstrates Supabase Row Level Security.`, section `Try the demo, no sign-up`. Buttons `Log in as Alice (owner)`, `Log in as Bob (member)`, `Log in as Victor (viewer)`, `Log in as Eve (outsider)` (all disabled while one is pending; errors go through `ErrorBanner`). Links `Sign up` (`/signup`) and `Log in` (`/login`). When signed in, a link `Open my teams` (`/teams`). Link `View a public demo board` → `/public/boards/{id}`, only when the RPC returns an id. Link `View the code on GitHub` → `https://github.com/Oleksandr-Perekhrest/supabase-rls-playground`.
- `e2e/demo.ts`: `demoLogin(page: Page, who: 'Alice (owner)' | 'Bob (member)' | 'Victor (viewer)' | 'Eve (outsider)'): Promise<void>` (goto `/`, click `Log in as ${who}`, expect URL `/teams`).

- [ ] **Step 1: Write failing tests**
  - `storage.test.ts`, with a `Map`-backed fake `Storage`: no tab id → `{}`. Tab id `t1` → `storageKey` `sb-demo-t1` and `storage` is the passed session object. `null` storage → `{}`. `leaveDemoTab` removes both keys (stub `globalThis.sessionStorage`).
  - `landing.spec.ts`: logged out, `/` shows the pitch, four demo buttons, `Sign up`, `Log in` and `View the code on GitHub`. Clicking `Log in as Victor (viewer)` lands on `/teams`, which lists `Acme Demo Team`, and the account button reads `Account: Victor`. Logging out from the profile menu returns to `/` (landing), and `/teams` then redirects to `/login`.
  - `demo-tabs.spec.ts` (Review Focus 2), one context and two pages. Page A: `demoLogin(A, 'Alice (owner)')`. Page B: `demoLogin(B, 'Eve (outsider)')`, B lists `Eve's Side Project` and not `Acme Demo Team`. `A.reload()` → A still shows `Account: Alice` and `Acme Demo Team`. B logs out → `A.reload()` still shows Alice. B's log-out request matches `/auth/v1/logout?scope=local` (`page.waitForRequest`). A reload can't prove this, because A's access token stays valid for an hour even after a global revoke. A third page in the same context, signed up as a regular user (`signUp` helper) before the demo logins, still shows its own account after all of this.
- [ ] **Step 2: Run and see failure**: `npm run test:unit -- storage` and `npm run test:e2e -- landing demo-tabs`.
- [ ] **Step 3: Implement** the modules and page and wire them in.
- [ ] **Step 4: Verify**: `npm run lint && npm run typecheck && npm run test:unit && npm run test:e2e`. Expected: all pass. That includes Plan 2's `auth.spec.ts`, which never relied on `/` redirecting.
- [ ] **Step 5: Commit** `feat(web): landing page with one-click demo logins and per-tab demo sessions`.

---

### Task 5: Attempt explanation, capabilities and the RLS panel

**Files:**
- Create: `web/src/demo/explain.ts`, `web/src/demo/explain.test.ts`, `web/src/demo/attempts.ts`, `web/src/demo/capabilities.ts`, `web/src/demo/capabilities.test.ts`, `web/src/demo/prefs.ts`, `web/src/demo/useCurrentTeamId.ts`, `web/src/demo/RlsPanel.tsx`
- Modify: `web/src/lib/rls.ts`, `web/src/lib/rls.test.ts`, `web/src/cards/attachmentsApi.ts`, `web/src/auth/AppLayout.tsx`, `web/src/auth/ProfileMenu.tsx`

**Interfaces:**
- `rls.ts`: guard detection moves **before** the `42501` check and matches by prefix only, with `GUARD_PREFIXES = ['demo_guard:', 'last_owner:', 'board_visibility:']`. **Replace** the existing test `maps a board_visibility 42501 to rejected` (`rls.test.ts:14`) with the guard expectation below. So `{ code: '42501', message: 'board_visibility: ...' }` → `RlsError('guard', '42501', ...)`. Add `fromStorageError(e: { message: string }): Error`: messages matching `/row-level security/i` → `RlsError('rejected', '42501', e.message)`, otherwise `new Error(e.message)`.
- `explain.ts`:

```ts
export type Outcome = 'allowed' | 'rejected' | 'filtered' | 'guard' | 'error'
export type GuardName = 'demo_guard' | 'last_owner' | 'board_visibility'
export interface GuardInfo { name: GuardName; title: string; description: string }
export interface Attempt { action: Action; outcome: Outcome; code: string | null; message: string; guard: GuardInfo | null; policies: PolicyInfo[]; at: number }
export const GUARDS: Record<GuardName, GuardInfo>
export const OUTCOME_TEXT: Record<Exclude<Outcome, 'guard'>, string>
export function explainAttempt(action: Action, error: unknown | null, now?: number): Attempt
```
  `policies` is always `likelyPolicies(action)`, guards included (the panel shows what RLS would decide). The message is `''` for allowed, otherwise the error message. Exact copy:
  - `OUTCOME_TEXT.allowed` = `Allowed by RLS`
  - `OUTCOME_TEXT.rejected` = `Rejected by RLS (error 42501)`
  - `OUTCOME_TEXT.filtered` = `Filtered out by RLS: 0 rows affected. You can't see or touch this row.`
  - `OUTCOME_TEXT.error` = `Failed (not an RLS decision)`
  - `GUARDS.demo_guard` = { title `Demo guard (not RLS)`, description `A separate trigger locks the shared demo team's structure (team, boards, membership, invites) so visitors can't break it. It runs before RLS, so RLS never got to decide. On your own teams only RLS applies.` }
  - `GUARDS.last_owner` = { title `Last-owner rule (not RLS)`, description `A trigger keeps at least one owner in every team.` }
  - `GUARDS.board_visibility` = { title `Board visibility rule (not RLS)`, description `A trigger lets only team owners make a board public or private. Members can still rename boards.` }
- `attempts.ts`: `recordAttempt(a: Attempt): void`, `useLastAttempt(): Attempt | null` (`useSyncExternalStore`), `clearAttempts(): void`. In-memory, one slot.
- `capabilities.ts`: `ACTION_LABELS: Record<Action, string>` (pinned labels used by tests: `card.edit` → `Edit cards`, `card.delete` → `Delete cards`, `invites.manage` → `Create invites`, `comment.create` → `Comment`, `board.publish` → `Make boards public`). `capabilityRows(role: Role | null): { action: Action; label: string; allowed: 'yes' | 'own' | 'no' }[]`, one row per entry of `ACTIONS` (Task 3) except `attachment.read`, in that order. Rule: `'yes'` if `can(role, a)`; else `'own'` if `can(role, a, { isAuthor: true, isCreator: true, isUploader: true })`; else `'no'`.
- `prefs.ts`: `useForbiddenMode(): [boolean, (on: boolean) => void]` (sessionStorage key `try-forbidden`, so it's per tab), `usePanelPinned(): [boolean, (on: boolean) => void]` (localStorage key `rls-panel`), `useShowAction(): (role: Role | null, action: Action, ctx?: PermissionContext) => boolean` = `forbidden || can(role, action, ctx)`. All three are backed by one small external store, so every subscriber updates together.
- `useCurrentTeamId(): string | null`. It runs in `AppLayout`, a parent route, so it uses `matchPath` on `useLocation().pathname`, not `useParams`. The team id comes from `/teams/:teamId` or `/teams/:teamId/settings` directly, from `/boards/:boardId` via `useBoard(boardId).data?.team_id`, otherwise null.
- `RlsPanel` is an `<aside aria-label="RLS demo panel">`, rendered by `AppLayout` when `isDemoUser(user) || pinned`. Contents:
  1. `Signed in as {display_name}`.
  2. `Role in this team: {role}` / `Role in this team: not a member` / `Open a team or board to see your role.`
  3. The table `What you can do here` (rows from `capabilityRows`, cells `Yes` / `Own only` / `No`). Shown only when a team is current.
  4. A checkbox labelled `Try forbidden actions`, with the hint `Shows every button. Clicks send real requests; RLS decides.`
  5. A `Last attempt` region (`role="status"`): the action label, the outcome text (guard title for guards), the message, then for a guard its description followed by `On a regular team, RLS would decide with:`, then each policy's `name`, `comment` and SQL (`using` / `with check`) in `<code>`. It ends with a footnote: `Postgres doesn't name the blocking policy; this is the likely one, from the generated policy map.`
- `ProfileMenu`: for non-demo users, a menu item `Show RLS panel` / `Hide RLS panel` toggles `usePanelPinned`.

- [ ] **Step 1: Write failing unit tests**

```ts
// rls.test.ts
expect(expectRows.bind(null, { data: null, error: { code: '42501', message: 'board_visibility: only team owners can change board visibility' } as PostgrestError }))
  .toThrow(expect.objectContaining({ kind: 'guard', code: '42501' }))
expect(fromStorageError({ message: 'new row violates row-level security policy' })).toMatchObject({ kind: 'rejected', code: '42501' })
expect(fromStorageError({ message: 'Payload too large' })).not.toBeInstanceOf(RlsError)
// explain.test.ts
expect(explainAttempt('card.edit', null, 1)).toMatchObject({ outcome: 'allowed', code: null, guard: null, at: 1 })
expect(explainAttempt('card.edit', new RlsError('filtered', null, 'No rows affected')).outcome).toBe('filtered')
expect(explainAttempt('card.create', new RlsError('rejected', '42501', 'new row violates row-level security policy')).outcome).toBe('rejected')
const g = explainAttempt('invites.manage', new RlsError('guard', 'P0001', 'demo_guard: invites is locked in the shared demo'))
expect(g.outcome).toBe('guard'); expect(g.guard?.title).toBe('Demo guard (not RLS)')
expect(g.policies.map((p) => p.name)).toEqual(['team_invites_insert'])
expect(explainAttempt('board.publish', new RlsError('guard', '42501', 'board_visibility: only team owners can change board visibility')).guard?.name).toBe('board_visibility')
expect(explainAttempt('card.edit', new Error('Failed to fetch')).outcome).toBe('error')
// capabilities.test.ts
const row = (r: Role | null, a: Action) => capabilityRows(r).find((x) => x.action === a)!.allowed
expect(row('owner', 'card.delete')).toBe('yes'); expect(row('member', 'card.delete')).toBe('own')
expect(row('viewer', 'comment.create')).toBe('no'); expect(row('viewer', 'comment.delete')).toBe('own')
expect(row(null, 'card.edit')).toBe('no')
expect(capabilityRows('member').some((x) => x.action === 'attachment.read')).toBe(false)
```
  Note `row('viewer', 'comment.delete')` is `'own'`: `can` lets any author delete their comment (spec §8.2, "author or owner").
- [ ] **Step 2: Run and see failure**: `npm run test:unit -- rls explain capabilities`.
- [ ] **Step 3: Implement** the modules, the panel and the layout/menu changes. Use `fromStorageError` in `uploadAttachment` / `deleteAttachment` / `useAttachments` in place of the raw rethrow.
- [ ] **Step 4: Verify**: `npm run lint && npm run typecheck && npm run test:unit`. Then manually, with the stack and `npm run dev`: log in as Victor and check that the panel shows `Role in this team: viewer` on the Acme board. Expected: PASS.
- [ ] **Step 5: Commit** `feat(web): RLS demo panel with role capabilities and attempt explanations`.

---

### Task 6: "Try forbidden actions": mutation metadata, denial logging, un-hidden buttons

**Files:**
- Create: `web/src/demo/attemptResult.ts` (pure: never imports `lib/supabase.ts`, which throws without env in CI's `checks` job), `web/src/demo/attemptResult.test.ts`, `web/src/demo/mutationCache.ts` (real deps + module augmentation), `web/e2e/forbidden.spec.ts`
- Modify: `web/src/App.tsx` (`new QueryClient({ mutationCache: createMutationCache(), ... })`), `web/src/lib/activity.ts`, `web/src/lib/activity.test.ts`, every component that calls `can(` (`boards/BoardPage.tsx`, `boards/ColumnView.tsx` (also computes the drag `disabled` flag), `cards/CardDialog.tsx`, `cards/Comments.tsx`, `cards/Attachments.tsx`, `teams/TeamPage.tsx`, `teams/TeamSettingsPage.tsx`), and the mutation hooks in `boards/api.ts` and `teams/api.ts`

**Interfaces:**
- `attemptResult.ts` (pure) and `mutationCache.ts` (wiring):

```ts
// attemptResult.ts
export type AttemptMeta = { action?: Action; boardId?: string; details?: Record<string, unknown> }
export function handleMutationResult(
  meta: AttemptMeta | undefined, error: unknown | null,
  deps: { record: (a: Attempt) => void; logDenied: (boardId: string, action: Action, details: Record<string, unknown>) => Promise<void> },
): void
// mutationCache.ts
declare module '@tanstack/react-query' { interface Register { mutationMeta: AttemptMeta } }
export function createMutationCache(): MutationCache  // onSuccess → handleMutationResult(mutation.meta, null, real deps); onError → (mutation.meta, error, real deps)
```
  `handleMutationResult` does nothing when `meta?.action` is missing. Otherwise it records `explainAttempt(action, error)`. It calls `logDenied` only when the outcome is `rejected` or `filtered` **and** `boardId` is set (`log_denied_attempt` needs a board, and guards aren't RLS denials). The real `logDenied` calls `rpc('log_denied_attempt', { p_board_id, p_action: action, p_details: details ?? {} })`, swallows its error with `console.warn` (a non-member's attempt can't be logged, which is expected), then invalidates `['activity', boardId]`.
- Every mutation that maps to an `Action` sets `meta.action`. Profile rename and `createTeam` have no `Action` and stay without meta. Card, column, comment, board and attachment mutations also set `boardId`. Card mutations add `details: { title }` where the title is known when `useMutation` is created. `meta` is fixed per `useMutation` in v5, so the shared `move` mutation has no title. The move mutation uses `'card.move'`. In `TeamSettingsPage`:
  - Revoke uses `'invites.revoke'`.
  - Remove member uses `'members.remove'`.
  - Leave team uses `'members.remove'` with `{ isSelf: true }`.
  - Role change uses `'members.manage'`.
- Every `can(role, …)` used to show or hide a control becomes `showAction(role, …)` from `useShowAction()`. The drag `disabled` flag (computed in `ColumnView`) uses `'card.move'`. `TeamPage`'s `Settings` link stays unconditional, because it's the only way to "Leave team".
- `activity.ts`: denied entries use `DENIED_PHRASES: Record<string, string>`, so the text is `${actor} tried to ${phrase} — denied by RLS`. The phrases: `card.create` create a card · `card.edit` edit a card · `card.move` move a card · `card.delete` delete a card · `column.create` add a column · `column.edit` rename a column · `column.delete` delete a column · `comment.create` comment · `comment.edit` edit a comment · `comment.delete` delete a comment · `board.rename` rename the board · `board.delete` delete the board · `board.publish` change board visibility · `attachment.upload` upload an attachment · `attachment.delete` delete an attachment. Unknown actions keep the Plan 2 fallback (`tried to cards.move`), so its existing test still holds.

- [ ] **Step 1: Write failing tests**
  - `attemptResult.test.ts`, with fakes for `record`/`logDenied`: (a) no meta → neither is called; (b) `{ action: 'card.edit', boardId: 'b1', details: { title: 'T' } }` with a filtered `RlsError` → `record` gets outcome `filtered` and `logDenied` gets `('b1', 'card.edit', { title: 'T' })`; (c) same meta with a `demo_guard` guard error → recorded, not logged; (d) success → recorded as `allowed`, not logged; (e) `rejected` without `boardId` → recorded, not logged.
  - `activity.test.ts`: `describeActivity({ action: 'card.move', details: {}, succeeded: false }, 'Olena', col)` → `Olena tried to move a card — denied by RLS`, and `card.edit` → `Victor tried to edit a card — denied by RLS`.
  - `forbidden.spec.ts` (each test uses a unique suffix `s`):
    1. *Filtered* (Review Focus 3): page A logs in as Bob (demo), opens Acme → `Product Launch`, and adds card `Forbidden ${s}` in `To do`. Page B (a second context) logs in as Victor and opens the same board: there's no `Add card` button. Victor checks `Try forbidden actions` → `Add card` appears. He opens card `Forbidden ${s}`, changes the title to `Hacked ${s}` and saves. The panel's `Last attempt` shows `Edit cards` and `Filtered out by RLS`, plus `cards_update`. After `reload()` the card is still titled `Forbidden ${s}`. Page A's `Activity` aside shows `Victor tried to edit a card — denied by RLS` without a reload.
    2. *Guard first* (Review Focus 4): Bob (demo) checks the toggle, opens Acme `Settings`, picks role `member` and clicks `Create invite`. The panel shows `Demo guard (not RLS)`, `On a regular team, RLS would decide with:` and `team_invites_insert`.
    3. *Rejected*: a regular owner signs up and creates a team and board. A second regular user joins as viewer (`inviteAndJoin`), pins the panel (`Show RLS panel`), turns on the toggle and clicks `Add card` → title `Nope` → `Add`. The panel shows `Rejected by RLS (error 42501)` and `cards_insert`, and the column has no `Nope`.
    4. *Allowed*: as Bob (demo) with the toggle off, adding a card shows `Allowed by RLS` in the panel.
- [ ] **Step 2: Run and see failure**: `npm run test:unit -- attemptResult activity` and `npm run test:e2e -- forbidden`.
- [ ] **Step 3: Implement**.
- [ ] **Step 4: Verify** the whole suite: `supabase test db && cd web && npm run lint && npm run typecheck && npm run test:unit && npm run test:integration && npm run test:e2e`. Expected: all pass. Plan 2's E2E specs (viewer sees no `Add card`, etc.) must still pass with the toggle off by default.
- [ ] **Step 5: Commit** `feat(web): try forbidden actions with denial logging and explained outcomes`.

---

### Task 7: Public boards: publish toggle, share link, anonymous read-only view

**Files:**
- Create: `web/src/public/PublicBoardPage.tsx`, `web/e2e/public-board.spec.ts`
- Modify: `web/src/public/api.ts`, `web/src/boards/api.ts`, `web/src/boards/BoardPage.tsx`, `web/src/App.tsx` (route outside `RequireAuth`), `web/src/landing/LandingPage.tsx` (only if Task 4's link needs adjusting)

**Interfaces:**
- `boards/api.ts`: `setBoardPublic(boardId: string, isPublic: boolean): Promise<{ id: string }[]>` (update + `.select('id')` + `expectRows`), plus `publicBoardLink(boardId: string): string` = `${window.location.origin}/public/boards/${boardId}`.
- `BoardPage` board menu (shown when any of rename/delete/publish is shown): a menu item `Make board public` / `Make board private` gated by `showAction(role, 'board.publish')`, mutation meta `{ action: 'board.publish', boardId }`, invalidating `['board', id]` and `['boards', teamId]`. When `board.is_public`, the heading row shows a badge `Public` and a read-only input labelled `Public link`, whose value is `publicBoardLink(id)`.
- `public/api.ts`: `usePublicProfiles(ids: string[]): UseQueryResult<Map<string, string>>`, which selects `profiles.select('id, display_name, avatar_url').in('id', ids)` and is disabled when `ids` is empty. Unknown ids render as `Unknown`.
- `PublicBoardPage` (`/public/boards/:boardId`, no auth required, works for signed-in non-members too). It reuses `useBoard`, `useColumns`, `useCards` and `useComments`. Exact copy:
  - Banner: `Public board — read-only view. Anyone with this link can see it.`
  - Not found or private: `This board is not public, or it does not exist.`
  - Columns are `role="region"` labelled with the column name. Cards are buttons with the card title and an assignee name. `?card={id}` opens a `role="dialog"` labelled with the card title, showing the description, `Assignee: {name}` and a `Comments` region with author names.
  - No drag-and-drop, no edit controls, no attachments, no activity feed, no members, no RLS panel.
  - For signed-out visitors, a footer link `Try the demo` → `/`.

- [ ] **Step 1: Write the failing E2E** `public-board.spec.ts`:
  1. A regular owner signs up, creates a team and board `Pub ${s}`, adds card `Visible ${s}`, sets themselves as assignee, and comments `hello ${s}`. Then `Make board public` → badge `Public`, and `Public link` holds `/public/boards/{id}`.
  2. A fresh logged-out context opens the link. It sees the banner, the column `To do` with `Visible ${s}`, and the assignee's display name. Opening the card shows the comment `hello ${s}` with the author's name. There's no `Activity` aside, no `Attachments` region, no `Add card`. Network assertion: record `page.on('request')` URLs and expect none containing `/rest/v1/team_members`, `/rest/v1/activity_log` or `/storage/v1/` (Review Focus 5).
  3. The owner clicks `Make board private`. The anonymous page reloads and shows `This board is not public, or it does not exist.` So does `/public/boards/00000000-0000-0000-0000-000000000000`.
  4. Rejected publish: Bob (demo) turns on the toggle on Acme `Product Launch` and clicks `Make board public`. The panel shows `Board visibility rule (not RLS)`, and after reload the board has no `Public` badge.
  5. Landing: logged out, `View a public demo board` opens `Public Roadmap` read-only with the card `Public boards`. Read-only: nothing is modified, so this works on the shared demo world.
- [ ] **Step 2: Run and see failure**: `npm run test:e2e -- public-board`.
- [ ] **Step 3: Implement**.
- [ ] **Step 4: Verify** the whole suite (same command as Task 6, Step 4). Expected: all pass.
- [ ] **Step 5: Commit** `feat(web): public boards with share link and anonymous read-only view`.

---

## Deferred items: where they go

| Item (source) | Decision |
|---|---|
| Demo guard fires before RLS on demo-team inserts (Plan 1 final) | **Task 5/6**: the panel names the guard and still shows the deciding RLS policy |
| Test 050 global counts break with a public demo board (Plan 2 table) | **Task 1** |
| Anon profile reads must list columns (PR #1) | **Task 7** `usePublicProfiles` (explicit columns) |
| Team-level activity feed (Plan 2 Task 11 note) | Stays deferred: not in the spec's UI list; `describeActivity` already supports it |
| Hosted demo account provisioning (`{key}@demo.local`, `DEMO_PASSWORD`) and credential restore via SQL | Plan 4 (reset-demo) |
| `DEMO_PASSWORD` secret on the hosted project; keep MFA enrollment off; GoTrue sign-in rate limit vs. `demo-login` calling from one Edge IP | Plan 5 (manual setup + README) |
| A visitor's global sign-out (`signOut({ scope: 'global' })`) ends other visitors' demo sessions for that user | Accepted: their tab returns to the landing page (Task 4 `SIGNED_OUT` path); README note in Plan 5 |
| Demo profile display-name edits not reset | Plan 4 (unchanged) |
| Every `demo-login` creates an `auth.sessions` row (plus refresh tokens) that nothing removes (implementation review) | Plan 4: the daily reset deletes demo/ghost sessions older than a day (SQL, as `postgres`) |
| A duplicated browser tab copies `sessionStorage`, so both copies share one demo session (implementation review) | Accepted: edge case; README note in Plan 5 |
| Public view shows names but not avatars (spec §7.4 mentions avatars; implementation review) | Plan 5 polish (seeded demo users have no avatars, so nothing is lost today) |
| GoTrue may rehash a bcrypt password on sign-in (cost 4 or > 10), and the credential lock would block that update (plan review S6) | Plan 4: restore demo/ghost passwords with `extensions.gen_salt('bf', 10)`, never cost 4 or > 10. Plan 5: smoke-test `demo-login` on the hosted project after the first deploy |
| `supabase secrets set` also pushes `[edge_runtime.secrets]` from config (plan review S1) | Task 2 uses `env(DEMO_PASSWORD)`, never a literal; Plan 5 sets the hosted secret explicitly |
| Optional hosted hardening: `auth.email.require_current_password` | Plan 5 (manual setup), if the hosted dashboard offers it |
