# Plan 4 — Ghosts, Daily Reset and Keep-Alive Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the shared demo feel alive and keep it clean. Ghost users (Dan, Olena) act on the demo team every ~3 minutes as normal authenticated users, so RLS applies, and Olena's denied attempts appear in the feed. A daily reset wipes and reseeds demo data, deletes demo attachments through the Storage API, and restores (or first provisions) demo/ghost accounts. A GitHub workflow keeps the hosted project from pausing.

**Architecture:** pg_cron runs SQL that calls `private.invoke_edge_function(name)`. That function reads the functions URL and a shared secret from Supabase Vault and sends a `pg_net` POST with header `x-cron-secret`. If Vault holds no config (local dev by default, a fresh hosted project), it sends nothing. Two new Edge Functions check the secret. `ghost-tick` signs in as a ghost with the anon key and `DEMO_PASSWORD`, does one action through the normal API, and signs out: no service role. `reset-demo` uses the service role for two things only: listing and removing demo objects through the Storage API, and calling the service-role-only RPC `reset_demo(p_password)`. That RPC restores demo accounts with SQL running as `postgres` (the Plan 3 credential lock blocks GoTrue), then runs the existing `private.reset_demo_data()`. The local `seed.sql` calls the same account function, so seed content and accounts are defined once.

**Tech Stack:** unchanged from Plan 3 (Supabase CLI 3.6.0, Postgres 17, pg_cron 1.6, pg_net 0.20, supabase_vault 0.3, Deno 2 Edge Runtime, Node 24, Vitest). GitHub Actions for keep-alive.

**Spec:** `docs/superpowers/specs/2026-12-14-team-kanban-rls-playground-design.md`. This plan implements §8.5, §8.6, the keep-alive part of §8.11, the `ghost-tick` part of §8.12, and the Plan 3 follow-ups assigned to Plan 4 (deferred table of `2026-12-14-plan-3-demo-experience.md`).

**Inputs from earlier plans:** `private.seed_demo_data()` (v2, `20261214001100`) and `private.reset_demo_data()` (`20261214000700`), the demo guard (ignores `auth.uid() is null`), trigger `lock_demo_credentials` (blocks only `supabase_auth_admin`), `public.log_denied_attempt(p_board_id, p_action, p_details)`, the `log_activity` triggers, `private.try_uuid`, the `demo-login` function (pattern for env, CORS, JSON errors), `web/tests/integration/helpers.ts` (`admin`, `createUser`, `createTeamWithBoard`, `invokeDemoLogin`), `scripts/functions-env.sh`, `scripts/local-env.sh`, and the `DENIED_PHRASES` for `card.move` / `card.edit` in `web/src/lib/activity.ts`.

**Project roadmap:** 1 Database & RLS (done) · 2 Frontend core (done) · 3 Demo experience (done) · **4 Ghosts + daily reset (this plan)** · 5 AWS, deploy, README.

## Global Constraints

- Everything in the repo (code, SQL comments, commit messages, docs) is in **English**.
- `ghost-tick` uses **only the anon key** and signs in as the ghost (spec §4: ghosts never bypass RLS for their actions). `reset-demo` may use `SUPABASE_SERVICE_ROLE_KEY`, only for the Storage API and the RPCs `demo_attachment_paths` / `reset_demo`. `web/src` is unchanged and stays anon-only.
- Demo/ghost accounts are `{key}@demo.local` for keys `alice, bob, victor, eve` (kind `demo`) and `dan, olena` (kind `ghost`), with display names `Alice, Bob, Victor, Eve, Dan, Olena`. Their password is `DEMO_PASSWORD`. Locally that is `local-dev-password`, which may appear only where it already does: `supabase/seed.sql`, `scripts/functions-env.sh` and the README.
- Credentials are restored with SQL as `postgres`, never with `auth.admin.updateUserById`. Passwords are hashed with `extensions.crypt(p, extensions.gen_salt('bf', 10))`, never cost 4 or > 10. A hash that already matches the password is left unchanged.
- The reset never touches non-demo data: teams with `is_demo = false`, their storage objects, and accounts without `app_metadata.demo_key`.
- Cron → function auth: header `x-cron-secret` must equal env `CRON_SECRET` (constant-time compare). Missing or wrong → `401 { error: 'unauthorized' }` before any other work. Both functions have `verify_jwt: false`.
- Config lives in Vault, never in a migration: secret `edge_functions_url` (locally `http://kong:8000/functions/v1`, checked from the DB container; hosted `https://<ref>.supabase.co/functions/v1`) and secret `cron_secret`. Local `CRON_SECRET` is the dev-only `local-cron-secret`.
- `edge_runtime.secrets` entries are `env(...)`, never literals (Plan 3: `supabase secrets set` pushes them to the hosted project).
- Migrations merged before are never edited. New migrations: `20261214001200_demo_accounts.sql`, `20261214001300_cron.sql`. After each: `supabase db reset`, `cd web && npm run gen:types && npm run gen:policies` (CI diffs both). Task 1 adds public RPCs, so `database.types.ts` changes and is committed. Task 2 changes neither file. No task changes policies.
- Integration tests that touch the shared demo world (ghost actions, reset) live in **one file**, so Vitest runs them sequentially. They create data with unique suffixes and never assume seeded counts.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **A visitor vandalised a demo account before the reset**: renamed the profile, changed `user_metadata`, linked another identity, enrolled MFA, or a visitor somehow changed the email. Expected: the next reset restores email, password, metadata, profile and identities, and logins keep working. Tested in Task 1 (pgTAP).
2. **The reset runs on a fresh hosted project with no demo accounts**, or finds Alice under a changed email. Expected: the accounts are provisioned once and found again by `demo_key`. No duplicates, no unique-key error. Tested in Task 1.
3. **Regular users' data survives the reset**: a regular team, its cards and its attachments. Expected: untouched. Only objects outside regular teams' folders are removed. Tested in Task 1 (paths) and Task 3 (end to end through the Storage API).
4. **RLS ever lets Olena's edit through.** Expected: the function fails loudly (`500 rls_violation`) instead of quietly reporting success. In the normal case the denial lands in the feed as `card.move` / `card.edit` with `succeeded = false`. Tested in Task 4.
5. **Cron fires with no configuration, or a stranger calls the functions.** No Vault config → no request, no error. Wrong or missing `x-cron-secret` → `401` and no side effects. Tested in Task 2 (pgTAP) and Tasks 3–4 (integration).

---

## File Structure

```
supabase/
  migrations/20261214001200_demo_accounts.sql   restore_demo_accounts, demo_attachment_paths, reset_demo
  migrations/20261214001300_cron.sql            pg_cron, pg_net, invoke_edge_function, three cron jobs
  seed.sql                                      (modify) calls restore_demo_accounts + seed_demo_data
  config.jsonc                                  (modify) functions ghost-tick, reset-demo; secret CRON_SECRET
  functions/_shared/cron.ts                     isCronRequest(req)
  functions/reset-demo/index.ts, deno.json
  functions/ghost-tick/index.ts, deno.json
  tests/database/130-demo-accounts.test.sql
  tests/database/140-cron.test.sql
scripts/functions-env.sh                        (modify) + CRON_SECRET
scripts/local-env.sh                            (modify) + CRON_SECRET in web/.env.test.local
scripts/local-cron.sh                           on|off: writes/removes the Vault config locally
scripts/keep-alive.sh                           one lightweight real request to the project
.github/workflows/keep-alive.yml                daily schedule + manual run
web/tests/integration/helpers.ts                (modify) invokeCron, demoClient
web/tests/integration/demo-world.test.ts        ghost-tick and reset-demo, sequential
README.md                                       (modify) local-dev steps for ghosts
```

---

### Task 1: Demo accounts restore, attachment paths and `reset_demo` RPC

**Files:**
- Create: `supabase/migrations/20261214001200_demo_accounts.sql`, `supabase/tests/database/130-demo-accounts.test.sql`
- Modify: `supabase/seed.sql`, `web/src/lib/database.types.ts` (regenerated)

**Interfaces:**
- Produces: `private.restore_demo_accounts(p_password text) returns void`, plpgsql, `security definer`, `search_path = ''`, execute revoked from `public, anon, authenticated`. Raises `22023` `restore_demo_accounts: password is required` when `p_password` is null or shorter than 6. For each of the six keys:
  1. Find the user by `raw_app_meta_data->>'demo_key' = key`, else by `email = key || '@demo.local'`.
  2. Not found → insert `auth.users` + an `email` identity with the same column set as today's `seed.sql` loop (token columns `''`, `email_confirmed_at = now()`), hashing with cost 10. The signup trigger creates the profile.
  3. Found → set `email` to `{key}@demo.local`, `encrypted_password` (re-hash only if it doesn't already match). `crypt()` raises `invalid salt` on `''`, `$2a$10$short` and similar, so do the compare inside `begin … exception when others then v_match := false; end` and treat a raise as "no match". One bad hash must never abort the nightly reset (checked locally), `phone = null`, `email_change = ''`, `email_change_token_new = ''`, `email_change_token_current = ''`, `phone_change = ''`, `phone_change_token = ''`, `confirmation_token`, `recovery_token` and `reauthentication_token` = `coalesce(…, '')` (NULL there breaks GoTrue sign-in), `banned_until = null`, `email_confirmed_at = coalesce(email_confirmed_at, now())`, `raw_app_meta_data = raw_app_meta_data || {provider: 'email', providers: ['email'], kind, demo_key}`, `raw_user_meta_data = {display_name}`.
  4. Delete the user's `auth.identities` rows whose provider isn't `email`, and insert the `email` identity if missing. Set the email identity's `identity_data.email` to `{key}@demo.local`. Delete their `auth.mfa_factors`, `auth.webauthn_credentials` and `auth.one_time_tokens` (passkeys and pending OTPs a vandal may have added).
  5. Upsert the profile: `kind`, `demo_key`, `display_name` = canonical name, `avatar_url = null`.
  6. Delete their `auth.sessions` idle for over a day: `greatest(created_at, updated_at, refreshed_at at time zone 'UTC') < now() - interval '1 day'` (GoTrue's refresh writes `refreshed_at`, a `timestamp without time zone`, and probably not `updated_at`) (refresh tokens cascade, checked: `refresh_tokens_session_id_fkey` is `on delete cascade`).
- Produces: `public.demo_attachment_paths() returns setof text`, `language sql stable security definer`, `search_path = ''`. Returns `name` of every `storage.objects` row in bucket `card-attachments` whose first folder is **not** the id of a team with `is_demo = false` (so demo teams, deleted teams and malformed paths). Execute: `service_role` only (revoke from `public, anon, authenticated`, grant to `service_role`).
- Produces: `public.reset_demo(p_password text) returns void`, plpgsql, security definer, `search_path = ''`. Calls `private.restore_demo_accounts(p_password)` then `private.reset_demo_data()`. Execute: `service_role` only. Both public functions get a `comment on function` explaining who calls them and why the service role is needed.
- `seed.sql` becomes a header comment plus `select private.restore_demo_accounts('local-dev-password');` and `select private.seed_demo_data();`. The `do $$` loop goes away.

- [ ] **Step 1: Write the failing test** `130-demo-accounts.test.sql` (same `begin` / `plan(n)` / `finish()` / `rollback` shape as 120). Start like 080: `delete from teams; delete from auth.users where raw_app_meta_data ? 'demo_key';`. Then:

```sql
select throws_ok($$ select private.restore_demo_accounts(null) $$, '22023', null, 'password required');
select lives_ok($$ select private.restore_demo_accounts('pw-130-a') $$, 'provisions from nothing');
select is((select count(*)::int from auth.users where email like '%@demo.local'), 6);
select is((select count(*)::int from auth.identities i join auth.users u on u.id = i.user_id
           where u.email like '%@demo.local' and i.provider = 'email'), 6);
select is((select string_agg(display_name || ':' || kind, ',' order by demo_key) from profiles where demo_key is not null),
  'Alice:demo,Bob:demo,Dan:ghost,Eve:demo,Olena:ghost,Victor:demo');
select ok((select encrypted_password like '$2a$10$%' and extensions.crypt('pw-130-a', encrypted_password) = encrypted_password
           from auth.users where email = 'alice@demo.local'), 'cost-10 hash of the password');
select lives_ok($$ select private.seed_demo_data() $$, 'seed works on provisioned accounts');
-- vandalise alice, then restore
select set_config('t.alice', (select id::text from auth.users where email = 'alice@demo.local'), true);
update auth.users set email = 'mallory@test.local', encrypted_password = '', phone = '123', email_change = 'm@test.local',
  raw_user_meta_data = '{"display_name":"Hacked"}' where id = current_setting('t.alice')::uuid;
update profiles set display_name = 'Hacked', avatar_url = 'https://example.com/x.png' where id = current_setting('t.alice')::uuid;
insert into auth.identities (id, user_id, provider, provider_id, identity_data, created_at, updated_at)
  values (gen_random_uuid(), current_setting('t.alice')::uuid, 'github', 'gh-1', '{}', now(), now());
insert into auth.sessions (id, user_id, created_at, updated_at) values
  (gen_random_uuid(), current_setting('t.alice')::uuid, now() - interval '3 days', now() - interval '2 days'),
  (gen_random_uuid(), current_setting('t.alice')::uuid, now(), now());
insert into auth.sessions (id, user_id, created_at, updated_at, refreshed_at) values
  (gen_random_uuid(), current_setting('t.alice')::uuid, now() - interval '3 days', now() - interval '3 days', (now() - interval '1 hour') at time zone 'UTC');
select lives_ok($$ select private.restore_demo_accounts('pw-130-a') $$, 'restores');
select is((select count(*)::int from auth.users where raw_app_meta_data->>'demo_key' = 'alice'), 1, 'no duplicate alice');
select is((select email || '|' || coalesce(phone, '') || '|' || email_change || '|' || (raw_user_meta_data->>'display_name')
           from auth.users where id = current_setting('t.alice')::uuid), 'alice@demo.local|||Alice');
select ok((select extensions.crypt('pw-130-a', encrypted_password) = encrypted_password from auth.users where id = current_setting('t.alice')::uuid));
select is((select display_name || '|' || coalesce(avatar_url, '') from profiles where id = current_setting('t.alice')::uuid), 'Alice|');
select is((select array_agg(provider)::text from auth.identities where user_id = current_setting('t.alice')::uuid), '{email}');
select is((select count(*)::int from auth.sessions where user_id = current_setting('t.alice')::uuid), 2, 'only the idle session is gone (refreshed one survives)');
-- a malformed hash does not abort the restore
update auth.users set encrypted_password = '$2a$10$short' where id = current_setting('t.alice')::uuid;
select lives_ok($$ select private.restore_demo_accounts('pw-130-a') $$, 'malformed hash is replaced, not fatal');
select ok((select extensions.crypt('pw-130-a', encrypted_password) = encrypted_password from auth.users where id = current_setting('t.alice')::uuid));
-- a matching hash is left alone
select set_config('t.hash', (select encrypted_password from auth.users where id = current_setting('t.alice')::uuid), true);
select private.restore_demo_accounts('pw-130-a');
select is((select encrypted_password from auth.users where id = current_setting('t.alice')::uuid), current_setting('t.hash'));
-- a regular user's old session survives
select tests.create_user('reg130');
insert into auth.sessions (id, user_id, created_at, updated_at)
  values (gen_random_uuid(), tests.get_user_id('reg130'), now() - interval '3 days', now() - interval '3 days');
select private.restore_demo_accounts('pw-130-a');
select is((select count(*)::int from auth.sessions where user_id = tests.get_user_id('reg130')), 1);
```
  Attachment paths: as `postgres`, insert a team `Reg 130` created by `reg130` (non-demo), then `storage.objects` rows (`bucket_id = 'card-attachments'`, the 060 insert pattern) named `{acme_id}/{uuid}/a.txt`, `{reg_team_id}/{uuid}/b.txt`, `{gen_random_uuid()}/{uuid}/c.txt` and `not-a-uuid/x/d.txt`. Assert `array(select p from demo_attachment_paths() p where p like any(<the four names>) order by 1)` equals the a, c and d names (not b). Grants: `has_function_privilege` is true for `service_role` and false for `anon` and `authenticated`, on both `public.demo_attachment_paths()` and `public.reset_demo(text)`; false for `authenticated` on `private.restore_demo_accounts(text)`. Finally `lives_ok(select public.reset_demo('pw-130-b'))`, then `Acme Demo Team` exists once and Alice's hash matches `pw-130-b`. Set `plan(n)` to the final count.

- [ ] **Step 2: Run and see it fail**: `supabase test db`. Expected: 130 fails (function does not exist), the rest pass.
- [ ] **Step 3: Write the migration and the new `seed.sql`.** Comment why this is SQL and not the Admin API (credential lock), why the cost is 10 (GoTrue rehashes cost 4 / > 10 on sign-in, and the lock would block that write), and why `demo_attachment_paths` is "everything not in a regular team's folder" (team ids change on each reset; orphans from a half-failed run are swept next time).
- [ ] **Step 4: Verify**: `supabase db reset && supabase test db && cd web && npm run gen:types && npm run gen:policies && npm run typecheck && npm run test:integration -- demo-login`. Expected: all pass; `database.types.ts` gains `demo_attachment_paths` and `reset_demo`; `policies.generated.json` unchanged.
- [ ] **Step 5: Commit** `feat(db): demo account restore, demo attachment paths and reset_demo RPC`.

---

### Task 2: Cron schedules through Vault and pg_net

**Files:**
- Create: `supabase/migrations/20261214001300_cron.sql`, `supabase/tests/database/140-cron.test.sql`, `scripts/local-cron.sh` (mode 100755)
- Modify: `README.md` (local-dev: how to turn ghosts on locally)

**Interfaces:**
- Migration: `create extension if not exists pg_net with schema extensions;` and `create extension if not exists pg_cron with schema pg_catalog;` (both verified installable on the local stack; pg_cron lands in `pg_catalog`, pg_net creates schema `net`).
- Produces: `private.invoke_edge_function(p_name text) returns bigint`, plpgsql, security definer, `search_path = ''`, execute revoked from `public, anon, authenticated`. `p_name` must be `ghost-tick` or `reset-demo`, else `22023` `invoke_edge_function: unknown function`. Reads `decrypted_secret` from `vault.decrypted_secrets` for names `edge_functions_url` and `cron_secret`. Either missing → returns null and sends nothing. After creating pg_net, `revoke select on net.http_request_queue, net._http_response from anon, authenticated;` and `revoke execute on function net.http_post(text, jsonb, jsonb, jsonb, integer), net.http_get(text, jsonb, jsonb, integer) from anon, authenticated;` (Supabase's event trigger grants them; the queue briefly holds `x-cron-secret`. `net` isn't API-exposed, so this is defense in depth; check the exact signatures with `\df net.*`). Add a 140 assertion that `anon` has no `select` on `net.http_request_queue`.
- Otherwise returns the id from `net.http_post(url := rtrim(url, '/') || '/' || p_name, headers := {"Content-Type": "application/json", "x-cron-secret": secret}, body := '{}'::jsonb, timeout_milliseconds := 30000)`.
- Cron jobs (`cron.schedule(name, schedule, command)`, idempotent by name):
  - `ghost-tick`: `*/3 * * * *`: `select private.invoke_edge_function('ghost-tick')`
  - `reset-demo`: `1 3 * * *` (off the `*/3` ghost minute, so a tick doesn't race the reset): `select private.invoke_edge_function('reset-demo')`
  - `purge-cron-history`: `30 3 * * *`: `delete from cron.job_run_details where end_time < now() - interval '7 days'`
- `scripts/local-cron.sh on|off` (cd to repo root like `gen-policies.sh`; `docker exec -i supabase_db_supabase-rls-playground psql -U postgres`). `on` reads `CRON_SECRET` from `supabase/functions/.env` (fails if missing: "run ./scripts/functions-env.sh") and creates or updates (`vault.create_secret` / `vault.update_secret`) `edge_functions_url = http://kong:8000/functions/v1` and `cron_secret`. Pass the secret to psql with `-v secret=…` and `:'secret'`, never by interpolating it into `-c`. `off` deletes both from `vault.secrets`. Any other argument prints usage and exits 1.
- README: under Local development, a short "Ghosts locally" note: ghosts and the reset don't run locally unless you run `./scripts/local-cron.sh on`; turn them off again before running E2E tests, since ghosts move cards in the shared demo world.

- [ ] **Step 1: Write the failing test** `140-cron.test.sql`. First `delete from vault.secrets where name in ('edge_functions_url', 'cron_secret');` (rolled back, so a developer's local config survives).

```sql
select has_extension('pg_cron'); select has_extension('pg_net');
select is((select schedule || ' ' || command from cron.job where jobname = 'ghost-tick'),
  '*/3 * * * * select private.invoke_edge_function(''ghost-tick'')');
select is((select schedule from cron.job where jobname = 'reset-demo'), '1 3 * * *');
select is((select schedule from cron.job where jobname = 'purge-cron-history'), '30 3 * * *');
select is(private.invoke_edge_function('ghost-tick'), null::bigint, 'no config: nothing sent');
select is((select count(*)::int from net.http_request_queue), 0);
select vault.create_secret('http://kong:8000/functions/v1/', 'edge_functions_url');
select vault.create_secret('secret-140', 'cron_secret');
select set_config('t.req', private.invoke_edge_function('reset-demo')::text, true);
select isnt(current_setting('t.req'), '', 'configured: request queued');
select is((select method::text || ' ' || url || ' ' || (headers->>'x-cron-secret') from net.http_request_queue where id = current_setting('t.req')::bigint),
  'POST http://kong:8000/functions/v1/reset-demo secret-140');
select throws_ok($$ select private.invoke_edge_function('accept-invite') $$, '22023', null, 'allow-list');
select ok(not has_function_privilege('authenticated', 'private.invoke_edge_function(text)', 'execute'));
select ok(not has_function_privilege('anon', 'private.invoke_edge_function(text)', 'execute'));
```
  The queue insert rolls back with the test, so no request is ever sent. If `net.http_request_queue` isn't empty at the start on a busy dev stack, compare counts before/after instead of `0`. The lookup uses the returned id, because with local cron on another session's committed row may also be in the queue.
- [ ] **Step 2: Run and see it fail**: `supabase test db`. Expected: 140 fails (no extension), the rest pass.
- [ ] **Step 3: Implement** the migration, `local-cron.sh` and the README note. Comment in the migration why config is in Vault (one migration serves local and hosted; secrets never land in git) and why null config is a quiet no-op.
- [ ] **Step 4: Verify**: `supabase db reset && supabase test db && cd web && npm run gen:types && npm run gen:policies && git diff --exit-code src/lib`. Then `./scripts/local-cron.sh on && ./scripts/local-cron.sh on` (idempotent), `docker exec -i supabase_db_supabase-rls-playground psql -U postgres -At -c "select count(*) from vault.secrets where name in ('edge_functions_url','cron_secret')"` → `2`, then `./scripts/local-cron.sh off` → count `0`. Expected: all pass, no diff.
- [ ] **Step 5: Commit** `feat(db): pg_cron schedules for ghosts and the daily reset via Vault and pg_net`.

---

### Task 3: Edge Function `reset-demo`

**Files:**
- Create: `supabase/functions/_shared/cron.ts`, `supabase/functions/reset-demo/index.ts`, `supabase/functions/reset-demo/deno.json` (same imports as `demo-login`), `web/tests/integration/demo-world.test.ts`
- Modify: `supabase/config.jsonc`, `scripts/functions-env.sh`, `scripts/local-env.sh`, `web/tests/integration/helpers.ts`

**Interfaces:**
- `_shared/cron.ts`: `export async function isCronRequest(req: Request): Promise<boolean>`: false when env `CRON_SECRET` is unset or empty, or the header `x-cron-secret` is missing; otherwise a constant-time compare (SHA-256 both with `crypto.subtle.digest`, XOR-compare the bytes).
- HTTP `POST /functions/v1/reset-demo`, `verify_jwt: false`. Order: `OPTIONS` → 204; non-POST → `405 { error: 'method_not_allowed' }`; not `isCronRequest` → `401 { error: 'unauthorized' }`; missing env (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `DEMO_PASSWORD`) → `500 { error: 'reset_failed', step: 'config' }`.
  1. `rpc('demo_attachment_paths')` → paths; `storage.from('card-attachments').remove(chunk)` in chunks of 100.
  2. `rpc('reset_demo', { p_password: DEMO_PASSWORD })`.
  - Success → `200 { removed_attachments: number }`. A storage error still runs step 2, then answers `500 { error: 'reset_failed', step: 'storage' }`. A database error → `500 { error: 'reset_failed', step: 'database' }`. `console.error` the step and message, never the password.
- Config: `functions["reset-demo"] = { enabled: true, verify_jwt: false, import_map: "./functions/reset-demo/deno.json", entrypoint: "./functions/reset-demo/index.ts" }` (Task 4 adds `ghost-tick` the same way). `edge_runtime.secrets.CRON_SECRET = "env(CRON_SECRET)"`.
- `functions-env.sh` also writes `CRON_SECRET=local-cron-secret`. `local-env.sh` appends `CRON_SECRET=<value from supabase/functions/.env>` to `web/.env.test.local` (fail with the same "run functions-env.sh" message if missing).
- `helpers.ts`: `invokeCron(fn: 'ghost-tick' | 'reset-demo', body?: unknown, opts?: { secret?: string | null; method?: string }): Promise<{ status: number; body: unknown }>` (anon `apikey` header; `x-cron-secret` = `opts.secret` if given, none when `null`, else `env('CRON_SECRET')`), and `demoClient(user: 'alice' | 'bob' | 'victor' | 'eve'): Promise<SupabaseClient<Database>>` (`invokeDemoLogin` + `setSession`).

- [ ] **Step 1: Write the failing test** `demo-world.test.ts`, `describe('reset-demo')` (Task 4 adds `describe('ghost-tick')` **before** it in the same file):
  - `rejects strangers`: no secret → 401, `secret: 'wrong'` → 401, `method: 'GET'` → 405.
  - `wipes demo data and keeps regular data` (Review Focus 3), suffix `s`:
    - Bob (`demoClient('bob')`) finds Acme's id and `Product Launch` (`teams` / `boards` select), adds card `Reset ${s}` to its first column, and uploads `${acmeId}/${cardId}/note-${s}.txt` (`text/plain`).
    - A regular user (`createUser`, `createTeamWithBoard`) adds card `Keep ${s}` and uploads `${teamId}/${cardId}/keep-${s}.txt`.
    - `admin.from('profiles').update({ display_name: 'Hacked' })` on Alice's profile (`demo_key = 'alice'`).
    - `invokeCron('reset-demo')` → 200 and `removed_attachments >= 1`.
    - Then via `admin`: `Acme Demo Team` exists with a different id; no card titled `Reset ${s}`; `storage.from('card-attachments').list(`${acmeId}/${cardId}`)` is empty; the regular card `Keep ${s}` and its file still exist; Alice's `display_name` is `Alice`; `invokeDemoLogin('alice')` → 200.
- [ ] **Step 2: Run and see it fail**: `cd web && npm run test:integration -- demo-world`. Expected: fails with `Missing CRON_SECRET` (helpers' `env()`), then, once `local-env.sh` is updated, with a non-200 from the functions gateway.
- [ ] **Step 3: Implement** the shared helper, function, config and scripts. Then `./scripts/functions-env.sh && supabase stop && supabase start && ./scripts/local-env.sh` so the new secret loads.
- [ ] **Step 4: Verify**: `npm run test:integration`. Expected: all integration tests pass.
- [ ] **Step 5: Commit** `feat(functions): reset-demo Edge Function`.

---

### Task 4: Edge Function `ghost-tick`

**Files:**
- Create: `supabase/functions/ghost-tick/index.ts`, `supabase/functions/ghost-tick/deno.json`
- Modify: `supabase/config.jsonc`, `web/tests/integration/demo-world.test.ts`

**Interfaces:**
- HTTP `POST /functions/v1/ghost-tick`, `verify_jwt: false`, same `OPTIONS` / 405 / 401 order as `reset-demo` (`isCronRequest`). Missing `SUPABASE_URL`, `SUPABASE_ANON_KEY` or `DEMO_PASSWORD` → `500 { error: 'ghost_failed' }`.
- Body (optional, for tests; only callers holding the secret get this far): `{ ghost?: 'dan' | 'olena', action?: GhostAction }` with `type GhostAction = 'move' | 'create' | 'comment' | 'edit_title' | 'attempt_move' | 'attempt_edit'`. Dan does the first four, Olena the last two. An unknown value or a mismatched pair → `400 { error: 'bad_request' }`. Validate with `Set`s (as in `demo-login`). An empty or non-JSON body means "pick at random". Only `ghost` → a random action for that ghost. Only `action` → the ghost that owns it.
- Random picks: ghost `dan` 75 % / `olena` 25 %. Dan: `move` 40, `comment` 25, `create` 20, `edit_title` 15. Olena: `attempt_move` 60, `attempt_edit` 40.
- The function signs in with `createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } }).auth.signInWithPassword({ email: `${ghost}@demo.local`, password: DEMO_PASSWORD })`, and always calls `signOut({ scope: 'local' })` in a `finally` (one session per tick would pile up 480 a day). Sign-in failure → `502 { error: 'ghost_login_failed' }`.
- Scope: boards of teams where `is_demo` is true, as the ghost sees them (`teams.select('id').eq('is_demo', true)`, then `boards` in those teams). No boards, or no cards/columns needed for the action → `200 { ghost, action, outcome: 'skipped' }`.
- Actions (every write uses `.select('id')` and checks the returned rows):
  - `move`: a random card among demo-board cards whose board has 2 or more columns (skip only when there is none), to a random **other** column of the same board, at `max(position) + 1` of the target column (1 if empty).
  - `create`: card in a random column among all demo-board columns, at `max(position) + 1` of that column (1 if empty), title from a fixed list of at least 8 plausible task titles, `created_by` defaulted. Then cap: if Dan has more than `GHOST_CARD_CAP = 5` cards on demo boards, delete his oldest (`created_at` asc) beyond the cap. RLS lets a member delete cards they created.
  - `comment`: on a random demo card, body from a fixed list of at least 8 short comments.
  - `edit_title`: one of Dan's own cards gets a new title from the list. With no own card it does `create` instead and reports `action: 'create'`.
  - `attempt_move` / `attempt_edit`: Olena tries the same update as `move` / `edit_title`, on any demo card. `attempt_move` picks like `move` (a card on a board with 2+ columns). Zero rows → `rpc('log_denied_attempt', { p_board_id, p_action: 'card.move' | 'card.edit', p_details: { title } })` → `200 { ghost: 'olena', action, outcome: 'denied', card_id, log_id }` (`log_id` = the uuid the RPC returns). One or more rows → `console.error` and `500 { error: 'rls_violation' }`.
  - Done → `200 { ghost, action, outcome: 'done', card_id }`, plus `from_column` and `to_column` for `move`. A PostgREST error → `500 { error: 'ghost_failed' }` with `console.error`.

- [ ] **Step 1: Write the failing tests**: in `demo-world.test.ts`, `describe('ghost-tick')` **above** `describe('reset-demo')`. Never compare host time with DB timestamps (Docker's clock can drift): assert on returned ids instead. In `beforeAll`, look up Dan's and Olena's ids via `admin.from('profiles').select('id').eq('demo_key', …)`.
  - `rejects strangers`: no secret → 401, wrong secret → 401, GET → 405, `{ ghost: 'dan', action: 'attempt_move' }` → 400, `{ ghost: 'mallory' }` → 400.
  - `olena's move is denied and logged` (Review Focus 4, spec §8.12): `{ ghost: 'olena', action: 'attempt_move' }` → 200, `outcome: 'denied'`. The `activity_log` row `id = log_id` (via `admin`) has `actor_id = olena`, `action = 'card.move'`, `succeeded = false`, and `details->>title` equal to that card's title. Snapshot `cards (id, column_id, title)` on demo boards through `admin` before the call; the card's `column_id` is unchanged afterwards.
  - `olena's edit is denied`: same for `attempt_edit` / `card.edit`, and the card title is unchanged.
  - `dan moves a card`: `{ ghost: 'dan', action: 'move' }` → `done`. The card's `column_id` now equals `to_column` (≠ `from_column`), and `activity_log` has a `cards.move` row with `actor_id = dan`, `details->>id = card_id` and `details->>to_column = to_column`.
  - `dan comments`: `comment` → `done`, and a `card_comments` row by Dan on `card_id` exists.
  - `dan keeps his cards capped`: `create` six times → each `done`. Afterwards Dan has at most 5 cards on demo boards (`admin` count over `cards.created_by = dan` joined to demo teams).
  - `random tick works`: empty body → 200, and `outcome` is one of `done`, `denied`, `skipped`.
- [ ] **Step 2: Run and see it fail**: `npm run test:integration -- demo-world`. Expected: ghost-tick tests fail (404 or non-200), reset-demo tests still pass.
- [ ] **Step 3: Implement** the function and add `functions["ghost-tick"]` to `config.jsonc`, then `supabase stop && supabase start`.
- [ ] **Step 4: Verify**:
  - `npm run test:integration`. Expected: all pass.
  - Cron chain, end to end: `./scripts/local-cron.sh on`, then `docker exec -i supabase_db_supabase-rls-playground psql -U postgres -At -c "select private.invoke_edge_function('ghost-tick')"`, wait a few seconds, then `... -c "select status_code, content from net._http_response order by id desc limit 1"`. Expected: `200` with an `outcome`. Then `./scripts/local-cron.sh off` and `supabase db reset`, so E2E starts from a clean demo world.
  - Whole suite: `supabase test db && cd web && npm run lint && npm run typecheck && npm run test:unit && npm run test:e2e`. Expected: all pass (ghosts off, so Plan 3's E2E specs aren't disturbed).
- [ ] **Step 5: Commit** `feat(functions): ghost-tick Edge Function with RLS-bound ghost actions`.

---

### Task 5: Keep-alive workflow

**Files:**
- Create: `scripts/keep-alive.sh` (mode 100755), `.github/workflows/keep-alive.yml`

**Interfaces:**
- `scripts/keep-alive.sh` reads env `SUPABASE_URL` and `SUPABASE_ANON_KEY`. If either is empty, it prints `::warning::keep-alive skipped: SUPABASE_URL / SUPABASE_ANON_KEY secrets are not set` and exits 0 (the secrets arrive in Plan 5; until then the schedule must not fail daily). Otherwise: `curl -fsS --max-time 30 -X POST "$SUPABASE_URL/rest/v1/rpc/demo_public_board_id" -H "apikey: $SUPABASE_ANON_KEY" -H "Content-Type: application/json" -d '{}'`, which is a real database query. It prints `keep-alive ok` on success and fails with curl's exit code otherwise.
- `keep-alive.yml`: `name: Keep-alive`; `on: schedule: - cron: '17 6 * * *'` plus `workflow_dispatch`; `permissions: contents: read`; one job on `ubuntu-latest`, `timeout-minutes: 5`: checkout, then `./scripts/keep-alive.sh` with `env: SUPABASE_URL: ${{ secrets.SUPABASE_URL }}`, `SUPABASE_ANON_KEY: ${{ secrets.SUPABASE_ANON_KEY }}`. A comment notes GitHub disables scheduled workflows after 60 days without repo activity (README note in Plan 5).

- [ ] **Step 1: Run the not-yet-existing script to see it fail**: `./scripts/keep-alive.sh`. Expected: "No such file or directory".
- [ ] **Step 2: Implement** both files.
- [ ] **Step 3: Verify**, with the local stack running:
  - `env -u SUPABASE_URL -u SUPABASE_ANON_KEY ./scripts/keep-alive.sh; echo $?` → the warning and `0`.
  - `SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_ANON_KEY="$(supabase status -o env | grep '^ANON_KEY=' | cut -d= -f2- | tr -d '"')" ./scripts/keep-alive.sh` → `keep-alive ok`.
  - `SUPABASE_URL=http://127.0.0.1:1 SUPABASE_ANON_KEY=x ./scripts/keep-alive.sh` → non-zero exit. (A bad key can't be checked locally: local Kong doesn't validate `apikey`, checked. Only the hosted project answers 401.)
  - `ruby -ryaml -e 'YAML.load_file(".github/workflows/keep-alive.yml")'` (or `npx --yes yaml-lint`) parses without error.
- [ ] **Step 4: Commit** `ci: daily keep-alive request against the Supabase project`.

---

## Deferred items: where they go

| Item (source) | Decision |
|---|---|
| Hosted demo account provisioning (Plan 3 table) | **Task 1**: `reset_demo` provisions missing accounts. Plan 5 runs `reset-demo` once after the first deploy |
| Credential restore via SQL, cost 10 (Plan 3 table, S6) | **Task 1** |
| Demo profile display-name edits not reset (Plans 2–3) | **Task 1** |
| Demo/ghost `auth.sessions` pile up (Plan 3 implementation review) | **Task 1** (sessions idle > 1 day) + **Task 4** (ghosts sign out every tick) |
| Demo reset must delete storage via the Storage API (Plan 2 table) | **Task 3** |
| Hosted Vault secrets `edge_functions_url` / `cron_secret`, function secrets `CRON_SECRET` / `DEMO_PASSWORD`, GitHub secrets `SUPABASE_URL` / `SUPABASE_ANON_KEY` for keep-alive | Plan 5 (manual setup + README) |
| Whether pg_cron activity prevents the 7-day pause (spec §5, unconfirmed) | Not relied on: keep-alive covers it (Task 5) |
| Scheduled workflows disabled after 60 days without activity | Plan 5 README note |
| The public demo board's id (and share links) changes with every reset | Accepted: the landing page always links the current id (`demo_public_board_id`); README note in Plan 5 |
| A stranger who signed up as `{key}@demo.local` before the first hosted reset gets their account adopted as the demo account | Accepted (it frees the reserved email); README note in Plan 5 |
| Ghost timing jitter | Not added: one action per 3-minute tick reads as natural enough (spec §11 leaves it to the builder) |
| Ghosts running locally disturb E2E specs | Off by default; README tells developers to turn them off before E2E (Task 2) |
| `net.*` objects are granted to PUBLIC by `supabase_admin`, so `postgres` can't revoke them; the queue briefly holds `x-cron-secret` (implementation) | Accepted: `net` isn't API-exposed; README note in Plan 5 |
| Integration tests run with `fileParallelism: false`: realtime tests would otherwise receive ghost comments from the public demo board (implementation) | Done in Task 4 |
| No `deno check` of Edge Functions in CI (implementation review) | Plan 5 CI |
| `npm run test:integration` resets the local demo world (implementation review) | Plan 5 README note |
| Hosted first deploy: confirm `auth.webauthn_credentials` exists (guarded anyway) and run `reset-demo` once to provision accounts | Plan 5 smoke test |
