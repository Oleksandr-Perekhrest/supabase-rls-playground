# Team Kanban — Supabase RLS Playground

A small team Kanban board that demonstrates Supabase, and above all Row Level Security (RLS), in
one deployed app. All authorization lives in Postgres policies; the React frontend holds no
security logic and uses only the anon key. Log in as one of four demo users with one click, turn
on "Try forbidden actions", and watch RLS reject or silently filter your request, while ghost users
keep the shared demo board moving in real time. The frontend runs on AWS (S3 + CloudFront, managed
with Terraform), and everything stays on free tiers.

**Live demo:** https://d3kbn70lzqedul.cloudfront.net

[![Web](https://github.com/Oleksandr-Perekhrest/supabase-rls-playground/actions/workflows/web.yml/badge.svg)](https://github.com/Oleksandr-Perekhrest/supabase-rls-playground/actions/workflows/web.yml)
[![DB tests](https://github.com/Oleksandr-Perekhrest/supabase-rls-playground/actions/workflows/db-tests.yml/badge.svg)](https://github.com/Oleksandr-Perekhrest/supabase-rls-playground/actions/workflows/db-tests.yml)
[![Deploy](https://github.com/Oleksandr-Perekhrest/supabase-rls-playground/actions/workflows/deploy.yml/badge.svg)](https://github.com/Oleksandr-Perekhrest/supabase-rls-playground/actions/workflows/deploy.yml)

## What it shows

- **Auth**: email + password and GitHub OAuth ([`web/src/auth/LoginPage.tsx`](web/src/auth/LoginPage.tsx),
  [`web/src/auth/SignupPage.tsx`](web/src/auth/SignupPage.tsx)), plus one-click demo users through the
  [`demo-login`](supabase/functions/demo-login/index.ts) Edge Function.
- **RLS**: every table and the attachment bucket, with policies in
  [`supabase/migrations/`](supabase/migrations/) (helpers in
  [`20261214000200_private_helpers.sql`](supabase/migrations/20261214000200_private_helpers.sql)) and
  pgTAP tests for each role in [`supabase/tests/database/`](supabase/tests/database/).
- **Realtime**: Postgres Changes on cards, columns, comments and the activity feed, plus live
  activity signals and presence, all on one private channel per board
  ([`20261214001000_realtime.sql`](supabase/migrations/20261214001000_realtime.sql),
  [`20261216000200_live_board.sql`](supabase/migrations/20261216000200_live_board.sql),
  [`web/src/live/BoardLiveProvider.tsx`](web/src/live/BoardLiveProvider.tsx)). Realtime applies RLS, so
  Eve never receives events from Acme's private boards. See [Realtime Authorization](#realtime-authorization).
- **Storage**: a private `card-attachments` bucket with team- and role-scoped policies
  ([`20261214000500_storage.sql`](supabase/migrations/20261214000500_storage.sql),
  [`web/src/cards/attachmentsApi.ts`](web/src/cards/attachmentsApi.ts)).
- **Edge Functions**: [`accept-invite`](supabase/functions/accept-invite/index.ts),
  [`demo-login`](supabase/functions/demo-login/index.ts),
  [`ghost-tick`](supabase/functions/ghost-tick/index.ts) and
  [`reset-demo`](supabase/functions/reset-demo/index.ts).
- **pg_cron**: the ghosts every minute and the daily reset, called through `pg_net`
  ([`20261214001300_cron.sql`](supabase/migrations/20261214001300_cron.sql)).

## Try it

Open the live demo and pick a demo user on the landing page. No signup needed.

- **Alice (owner)** of "Acme Demo Team": RLS allows her everything in the team. On the shared demo
  team the demo guard still locks membership, invites, board deletion and board visibility (see
  [Rules that are not RLS](#rules-that-are-not-rls)); try it and the panel says so.
- **Bob (member)**: can create and edit boards, columns and cards and write comments, but can't
  delete other people's cards, change board visibility or manage the team.
- **Victor (viewer)**: read-only. Turn on **Try forbidden actions** in the RLS panel: the UI stops
  hiding buttons he isn't allowed to use, every click sends the real request, and the panel shows
  what RLS did and the policy that most likely decided it.
- **Eve (outsider)**: owns "Eve's Side Project" and is not in Acme. Open Alice in one tab and Eve in
  another (demo sessions are per tab): Eve can't see Acme's private boards, and Realtime never
  delivers their changes to her tab.
- **Public boards**: "View a public demo board" on the landing page opens Acme's "Public Roadmap"
  logged out, read-only. This is RLS for the `anon` role.
- **Ghosts**: every minute Dan (member) or Olena (viewer) acts on the demo board as a normal user.
  Olena only attempts edits, and the activity feed shows "Olena tried to … — denied by RLS".
- **Daily reset**: the shared demo world is wiped and reseeded every day at 03:01 UTC. Your own
  teams (after a regular signup) are never touched.

## How authorization works

All authorization is in Postgres. The frontend hides buttons by role only as a convenience
([`web/src/lib/permissions.ts`](web/src/lib/permissions.ts)); the database decides.

- Policies call small helper functions in a `private` schema that the API doesn't expose:
  `private.is_team_member(team_id)`, `private.team_role(team_id)` and
  `private.has_role_at_least(team_id, min_role)`, plus board-level variants. They are
  `security definer`, `stable` and have a fixed `search_path`, so policies on `team_members` don't
  recurse into themselves.
- Policies read the current user as `(select auth.uid())`, so Postgres evaluates it once per
  statement instead of once per row.
- RLS denies in two different ways, and the RLS panel shows both:
  - **Rejected with an error**: an INSERT, or an UPDATE that fails `WITH CHECK`, returns Postgres
    error `42501`. The panel shows "Rejected by RLS (error 42501)" with the message.
  - **Silently filtered**: a forbidden UPDATE, DELETE or SELECT just affects or returns zero rows.
    Every write in the app asks for the changed rows back (`.select()`), so the panel can say
    "Filtered out by RLS: 0 rows affected. You can't see or touch this row."
    ([`web/src/lib/rls.ts`](web/src/lib/rls.ts), [`web/src/demo/explain.ts`](web/src/demo/explain.ts)).
- Postgres never names the policy that blocked a request. The panel shows the likely one from a
  display-only map generated from `pg_policy`, the same data as the table below.

## RLS rules

This table is generated from the `pg_policy` comments in the database
(`scripts/gen-policies.sh` → [`web/src/lib/policies.generated.json`](web/src/lib/policies.generated.json)
→ [`scripts/gen-rls-docs.mjs`](scripts/gen-rls-docs.mjs)); CI fails if it is out of date.

<!-- rls-policies:start -->
| Table | Operation | Rule | Policy |
|---|---|---|---|
| activity_log | select | Team members can read their team's activity log. Nobody can insert, edit or delete entries directly. | `activity_log_select` |
| boards | delete | Only team owners can delete boards. | `boards_delete` |
| boards | insert | Owners and members can create boards in their team. | `boards_insert` |
| boards | select | Team members can see their team's boards. Reads the row's own team_id (not a lookup by id), so INSERT ... RETURNING works for members. | `boards_select_member` |
| boards | select | Anyone, including logged-out visitors, can see public boards. | `boards_select_public` |
| boards | update | Owners and members can edit boards in their team (making a board public is further restricted to owners by a trigger). | `boards_update` |
| card_comments | delete | Authors can delete their own comments; team owners can delete any comment on their boards. | `card_comments_delete` |
| card_comments | insert | Owners and members can comment on cards of their team's boards, as themselves. | `card_comments_insert` |
| card_comments | select | Anyone who can see a board can see the comments on its cards. | `card_comments_select` |
| card_comments | update | You can edit only your own comments, while you are still an owner or member of the team. | `card_comments_update` |
| cards | delete | Owners can delete any card; members can delete only cards they created. | `cards_delete` |
| cards | insert | Owners and members can create cards, as themselves, in a column of that board; the assignee must be a team member. | `cards_insert` |
| cards | select | Anyone who can see a board can see its cards. | `cards_select` |
| cards | update | Owners and members can edit cards; the column must belong to the card's board and the assignee must be a team member. | `cards_update` |
| columns | delete | Only team owners can delete columns. | `columns_delete` |
| columns | insert | Owners and members can add columns to their team's boards. | `columns_insert` |
| columns | select | Anyone who can see a board can see its columns. | `columns_select` |
| columns | update | Owners and members can rename and reorder columns on their team's boards. | `columns_update` |
| profiles | select | You can see your own profile, profiles of people who share a team with you, and assignees or commenters on public boards. | `profiles_select` |
| profiles | update | You can update only your own profile (display name and avatar only, enforced by column grants). | `profiles_update` |
| team_invites | delete | Only team owners can revoke invites. | `team_invites_delete` |
| team_invites | insert | Only team owners can create invites, as themselves. | `team_invites_insert` |
| team_invites | select | Only team owners can see invites. | `team_invites_select` |
| team_members | delete | Owners can remove members; anyone can remove themselves (leave the team). | `team_members_delete` |
| team_members | insert | Only team owners can add members. | `team_members_insert` |
| team_members | select | Team members can see who else is in their team. | `team_members_select` |
| team_members | update | Only team owners can change member roles. | `team_members_update` |
| teams | delete | Only team owners can delete the team. | `teams_delete` |
| teams | insert | Any signed-in user can create a team as themselves. | `teams_insert` |
| teams | select | Team members can see their teams. | `teams_select` |
| teams | update | Only team owners can rename the team. | `teams_update` |
| storage.objects | delete | Team owners can delete any attachment in their team; uploaders can delete their own while they are still a member or owner of that team. | `card_attachments_delete` |
| storage.objects | insert | Owners and members can upload attachments to a card that belongs to the team in the path; paths must be exactly {team_uuid}/{card_uuid}/file with canonical lowercase uuids. | `card_attachments_insert` |
| storage.objects | select | Team members can read attachments under their team's folder. | `card_attachments_select` |
<!-- rls-policies:end -->

## Realtime Authorization

Each board has one private Realtime channel, topic `board:<board uuid>`. Realtime checks who may
join and send against RLS policies on `realtime.messages`
([`20261216000200_live_board.sql`](supabase/migrations/20261216000200_live_board.sql)):

- `board_live_receive` (select, anon and signed in): anyone who can read the board can join and
  hear its Postgres Changes, live signals and presence. Outsiders, and anon on a private board, get
  `CHANNEL_ERROR`. A public (non-private) channel with the same topic hears nothing.
- `board_live_send` (insert, signed in only): only members of the board's team (owner, member or
  viewer) can send broadcast and presence on it. Signed-in outsiders and anon on a public board can
  listen but not send, so they cannot post signals under someone else's name to the team's viewers.

Live signals ("Bob is editing") are cosmetic. The sender declares its own name in the payload,
nothing checks it beyond team membership, so a member could pick another member's name. They never authorize
anything: every real change still goes through the table policies above. The ghost avatars in the
board header come from the `board_ghosts` RPC (the board's ghost members), not from real presence.

On a public board, the team members' display names appear in live signals and in the presence row for
everyone who can read the board, signed-out visitors included. Names are chosen by the user and are
cosmetic, but they are visible (assignee names on public boards already are).

Tests: [`web/tests/integration/live-channel.test.ts`](web/tests/integration/live-channel.test.ts).

## Rules that are not RLS

A few rules are triggers, not policies. RLS judges one row at a time against the current user; it
can't compare a row's old and new values column by column, can't reason about the other rows of a
team, and doesn't govern writes made by Supabase's own services. The table guards below raise
a named error, and the RLS panel labels it "not RLS". The demo credential lock fails inside the Auth
API instead, which the app never calls, so it never reaches the panel.

- **Demo guard** (`demo_guard:`, [`20261214000700_demo.sql`](supabase/migrations/20261214000700_demo.sql)):
  on `is_demo` teams nobody can delete the team or its boards, change membership or roles, or create
  invites. Cards, columns, comments and attachments stay editable under RLS. It is outside RLS
  because it isn't about who you are (it stops Alice, the owner, too) but about keeping the shared
  demo usable for the next visitor. Regular teams are never affected.
- **Last-owner rule** (`last_owner:`, [`20261214000200_private_helpers.sql`](supabase/migrations/20261214000200_private_helpers.sql),
  race fix in [`20261214000800_hardening.sql`](supabase/migrations/20261214000800_hardening.sql)):
  a team always keeps at least one owner. Whether a demotion or removal is allowed depends on the
  team's other members, and two co-owners removing each other at once must be serialized with a row
  lock. Neither fits a per-row policy.
- **Board visibility rule** (`board_visibility:`, error `42501`,
  [`20261214000200_private_helpers.sql`](supabase/migrations/20261214000200_private_helpers.sql)):
  only owners can make a board public or private, while members may still rename it. An UPDATE
  policy can't tell which column changed, so this needs a trigger comparing `old.is_public` and
  `new.is_public`.
- **Demo credential lock** (`demo_guard:`, [`20261214001100_demo_experience.sql`](supabase/migrations/20261214001100_demo_experience.sql)):
  a trigger on `auth.users` stops the Auth service from changing the email, phone or password of a
  demo or ghost account, so no visitor can hijack one. Those writes come from the Auth service's own
  database role, not from an API request, so no RLS policy sees them.
- **Demo board visibility lock** (`demo_guard:`, [`20261214001100_demo_experience.sql`](supabase/migrations/20261214001100_demo_experience.sql)):
  on demo teams even the owner can't flip a board's visibility, so "Public Roadmap" stays public and
  "Product Launch" stays private. Same old-vs-new comparison as the visibility rule, keyed on
  `teams.is_demo`.

## Where the service role is used

The service role bypasses RLS, so it appears in exactly two Edge Functions and never in the
frontend (CI fails if `web/src` mentions it):

- **`accept-invite`**: one validated membership insert. The invitee isn't a team member yet, so no
  RLS policy can let them add themselves. The function verifies the caller's JWT, then calls the
  `accept_invite` RPC (executable by the service role only), which checks that the token exists, is
  not expired or used, inserts the membership and marks the invite used.
- **`reset-demo`**: the Storage API (deleting demo attachments; Supabase blocks direct deletes from
  `storage.objects`) and the RPCs `demo_attachment_paths` and `reset_demo`, which reseed the demo
  teams and restore demo account credentials. It runs from cron with a shared secret, not for a user.

`ghost-tick` and `demo-login` use only the anon key: ghosts sign in as themselves and go through RLS
like any visitor.

## Architecture

```mermaid
flowchart LR
  browser["Browser (React SPA, anon key)"]
  subgraph aws["AWS"]
    cf["CloudFront"] --> s3["S3 bucket (private, OAC)"]
  end
  subgraph supabase["Supabase"]
    api["REST / Realtime / Auth / Storage"]
    fns["Edge Functions: accept-invite, demo-login"]
    jobs["Edge Functions: ghost-tick, reset-demo"]
    pg[("Postgres + RLS")]
    cron["pg_cron"] --> net["pg_net"]
    net -->|"x-cron-secret"| jobs
    api --> pg
    fns --> api
    jobs --> api
  end
  browser --> cf
  browser --> api
  browser --> fns
  gha["GitHub Actions"] -->|"Supabase CLI: db push, functions deploy"| supabase
  gha -->|"OIDC role: S3 sync, CloudFront invalidation"| aws
```

## Local development

Requirements: Docker, the [Supabase CLI](https://supabase.com/docs/guides/cli) (3.6), Node 24.

```sh
./scripts/functions-env.sh      # writes supabase/functions/.env (DEMO_PASSWORD, CRON_SECRET for the Edge Functions)
supabase start                # local Postgres, Auth, Storage, Realtime, Edge Functions
./scripts/local-env.sh        # writes web/.env.local and web/.env.test.local from `supabase status`
cd web && npm ci && npm run dev   # http://127.0.0.1:3000
```

Or all of it in one command (Docker must be running; safe to re-run, it restarts the stack only when
the functions env is new or a service has stopped):

```sh
cd web && npm run dev:local
```

The Edge Functions read `supabase/functions/.env` only when the stack starts: after re-running
`./scripts/functions-env.sh` on an existing setup, restart with `supabase stop && supabase start`.

Local demo logins (seeded): `alice@demo.local` / `local-dev-password` (also `bob@`, `victor@`, `eve@`).

Ghosts locally: the ghost users and the daily reset do not run locally unless you run
`./scripts/local-cron.sh on` (it writes the Vault config the cron jobs read; `off` removes it).
Turn them off again before running E2E tests, since ghosts move cards in the shared demo world.

After adding or changing a migration, run `supabase db reset` and regenerate the client types with
`cd web && npm run gen:types` (CI fails if the committed types are out of date).

Tests:

```sh
supabase test db              # pgTAP RLS tests
cd web
npm run lint && npm run typecheck && npm run test:unit
npm run test:integration      # Edge Functions and Realtime against the local stack
npm run test:e2e              # Playwright (Chromium)
```

Note: `npm run test:integration` runs `reset-demo`, so it resets the local demo world.

## Deploy your own

Everything below stays on free tiers.

1. **AWS account** (Free plan). Upgrade to the Paid plan before the 6-month Free plan closes, or the
   account is closed; steady-state cost is cents per month.
2. **Terraform**: bootstrap the state bucket and run `terraform apply` once locally, following
   [`infra/README.md`](infra/README.md). Set `github_repo` to your own `<owner>/<repo>`, and
   `github_owner_id` / `github_repo_id` to its numeric ids: they default to this repository, and the
   deploy role trusts only that repo's `main`, matched by GitHub's immutable OIDC subject claim.
3. **Supabase project** (free). The migrations enable `pg_cron` and `pg_net` themselves. In the
   dashboard:
   - Auth → URL configuration: **Site URL** = `https://<dist>.cloudfront.net` (the `site_url`
     output of the Terraform step); **Redirect URLs** = `https://<dist>.cloudfront.net/**`, so
     sign-in redirects back to deep links such as `/invite/<token>` are explicitly allowed.
   - Auth → Sign In / Providers → Email: **"Confirm email" off** (email delivery is a non-goal, and
     the built-in SMTP only mails team members); **"Secure password change" on**.
   - MFA off (a visitor could otherwise enroll a factor on a shared demo account).
   - Raise the sign-in rate limit: every demo login comes from the Edge Function's IPs.
   - Optional: require the current password to change it (`require_current_password`), if offered.
4. **GitHub OAuth app** for Supabase Auth, with callback URL
   `https://<ref>.supabase.co/auth/v1/callback`; put its client id and secret into the GitHub
   provider in the Supabase dashboard.
5. **Function secrets and Vault.** Run `supabase login` once, then export the values first (`secrets set` also pushes
   `edge_runtime.secrets` from [`supabase/config.jsonc`](supabase/config.jsonc), which are
   `env(...)` references).

   ```sh
   export DEMO_PASSWORD=… CRON_SECRET=…
   supabase secrets set --remote=<ref> DEMO_PASSWORD="$DEMO_PASSWORD" CRON_SECRET="$CRON_SECRET"
   ```

   (CLI 3.6 uses `--remote`, not `--project-ref`.) Then in the SQL editor:

   ```sql
   select vault.create_secret('https://<ref>.supabase.co/functions/v1', 'edge_functions_url');
   select vault.create_secret('<CRON_SECRET>', 'cron_secret');
   ```

6. **GitHub Actions** (Settings → Secrets and variables → Actions):
   - Variables: `AWS_REGION`, `AWS_ROLE_ARN`, `S3_BUCKET`, `CLOUDFRONT_DISTRIBUTION_ID`,
     `SITE_URL`, `SUPABASE_PROJECT_REF`.
   - Secrets: `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`.

   No AWS keys: the Deploy workflow assumes the Terraform-created role via OIDC, and only from `main`.
   The trust checks the branch, not the workflow file: never give `id-token: write` to a workflow
   triggered by `pull_request_target`, `workflow_run` or `issue_comment` (or any workflow that runs
   PR code), since those run on `main`'s ref.
7. **Branch protection** on `main`, requiring exactly these checks:
   `Lint, typecheck, unit tests, build`, `Integration and E2E tests (local Supabase)`,
   `pgTAP RLS tests`, `functions`, `workflows`. Also enable "Require branches to be up to date
   before merging": Deploy doesn't re-run the tests and runs alongside the web workflow on push to
   `main`. Not the Infra workflow's Terraform check: `infra.yml`
   only runs when `infra/**` changes and would block unrelated PRs.
8. **First deploy**: push to `main` (or run Deploy manually on `main`). Then provision the demo
   accounts once:

   ```sh
   curl -X POST https://<ref>.supabase.co/functions/v1/reset-demo -H "x-cron-secret: $CRON_SECRET"
   ```

   and re-run Deploy so the smoke test passes.

## Free tier

| Item | Expected usage | Limit |
|---|---|---|
| Ghost Edge Function calls | ~43k/month (every minute) | 500k |
| Other Edge Function calls | low thousands | — |
| DB size | < 50 MB (reset daily) | 500 MB |
| Storage | < 100 MB (1 MB cap, reset daily) | 1 GB |
| Realtime connections | handful | 200 concurrent peak |
| Realtime messages | ~0.2M/month from ghosts (about 4 per minute, plus a few per visitor) | 2M/month (also 100 messages/s) |
| CloudFront | ≪ 1 GB/month | 1 TB always free |
| S3 | few MB | pennies (credits, then Paid plan) |

## Known trade-offs

- **An owner can add any user by UUID.** The `team_members_insert` policy checks only that the
  caller owns the team, not that the added user agreed, and user ids are not secret: `profiles_select`
  shows them to teammates, and public boards show the ids of assignees and commenters to anyone.
  The app itself adds people only through invites. Being added exposes the added user's `profiles`
  row (display name, avatar, account kind, sign-up time; no email) to that team's members; it gives
  nobody access to the added user's own teams or data, and the added user can leave at any time
  (`team_members_delete` lets anyone remove themselves).
- **Realtime DELETE events can't be RLS-filtered**, so they would leak row ids to other tenants.
  The app doesn't subscribe to deletes; it learns about them from the `*.delete` entries in the
  activity log, which are RLS-filtered.
- **A global sign-out by one visitor ends every visitor's session as that demo user.** The app signs
  out locally only, but anyone can call the Auth API with `scope: 'global'`; the other tabs return
  to the landing page.
- **A duplicated browser tab shares one demo session**, because the browser copies `sessionStorage`
  into the copy.
- **The demo public board's id changes with every reset.** The landing page always links the
  current one; older share links stop working.
- **An account registered as `{key}@demo.local` before the first hosted reset is adopted** as that
  demo account (it frees the reserved email).
- **`net.*` grants are PUBLIC**: pg_net's objects are owned by `supabase_admin`, so migrations can't
  revoke them, and the request queue briefly holds `x-cron-secret`. Mitigated because the `net`
  schema isn't exposed through the API.
- **Scheduled workflows are disabled after 60 days without repository activity**, including
  keep-alive, which protects the Supabase project from the 7-day inactivity pause.
- **Old hashed assets accumulate in S3** (the deploy never deletes them, so open tabs keep working);
  this costs pennies.
- **The 403/404 → `/index.html` fallback also answers a missing `/assets/*.js` with HTML and 200.**
  Old assets are kept, so this only hits truly unknown paths.
- **The smoke test's `cron-guard` check can't tell a missing `CRON_SECRET` from a set one.** The
  guard rejects every request when the secret is unset, so the expected 401 also comes back then;
  a missing secret shows up as ghosts and resets not running.
- **Avatar URLs act like tracking pixels for anonymous viewers.** Public boards load each
  assignee's and commenter's `https` avatar from wherever it is hosted, so that host sees the
  viewer's IP (the referrer is not sent).
- **`DRY_RUN=1 scripts/deploy-web.sh` prints commands without shell quoting**, so its output is
  for reading, not for copy-pasting when paths contain spaces.

## Built with

Designed and built with the [superpowers](https://github.com/obra/superpowers) workflow for Claude
Code: brainstormed spec, reviewed plans and test-driven tasks, all in
[`docs/superpowers/`](docs/superpowers/).
