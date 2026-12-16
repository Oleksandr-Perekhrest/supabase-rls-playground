# Team Kanban — Supabase RLS Playground: Design

Date: 2026-12-14
Status: Draft for approval

## 1. Intent and why

The owner knows Supabase and Row Level Security (RLS) only superficially and wants to learn them hands-on by building a real, deployed web app. The repository is also a **public portfolio piece**: a stranger landing on the GitHub repo or the live URL should understand within a minute what Supabase offers and see RLS working.

Secondary goals: learn the basics of deploying a web app on AWS, and learn the superpowers (Claude Code plugin) development workflow while building it.

The app is a small **team Kanban board**. It is chosen because it naturally exercises every major Supabase feature, and especially multi-tenant, role-based RLS.

## 2. Goals

- Showcase Supabase's main strengths in one coherent app:
  - **Auth**: email + password and GitHub OAuth, plus one-click demo users.
  - **RLS** as the central topic. All authorization lives in Postgres policies. The frontend holds no security logic.
  - **Realtime**: other people's (and ghosts') changes appear live.
  - **Storage**: card attachments protected by the same team/role rules.
  - **Edge Functions**: invites, demo login, ghost users, demo reset.
  - **pg_cron**: scheduled jobs inside the database.
- A **public demo mode** that lets any visitor experience RLS without signing up.
- **Ghost users** that periodically act on the demo board, so the app feels multi-user even with a single visitor.
- Automated tests proving the RLS rules (positive and negative cases).
- Frontend deployed on AWS (S3 + CloudFront), infrastructure as code, CI/CD via GitHub Actions.
- **Everything runs on free tiers** (details in §9).
- A README that explains every RLS rule in plain language ("who can do what, and why").

## 3. Non-goals

- Self-hosting Supabase on AWS.
- A custom domain (costs money; the `*.cloudfront.net` URL is used).
- Email delivery (invites are in-app, not sent by email).
- A production-grade product (billing, notifications, mobile apps, i18n).
- Per-visitor isolated demo sandboxes. The demo is one shared world (decided).

## 4. Anti-goals (would be a failure even if it "works")

- Any authorization enforced only in the frontend, or any client code using the `service_role` key.
- Ghost users bypassing RLS for their *actions*. They must act as normal authenticated users.
- Anything that accrues AWS or Supabase cost in the background (EC2, NAT, RDS, paid add-ons).
- Demo accounts that a visitor can hijack permanently (for example by changing the demo password or email).
- A repo a stranger can't understand: missing README, unexplained policies.

## 5. Constraints

- **Language:** everything in the repo, UI, commits and docs is in English.
- **Supabase Free plan:** 2 projects, 500 MB DB, 1 GB storage, 5 GB egress, 500k Edge Function invocations/month, 200 concurrent realtime connections. **The project pauses after 7 days of low activity.** Whether pg_cron activity counts as activity is unconfirmed.
- **AWS (new account, created after 2025-07-15):** Free plan with up to $200 credits that **closes after 6 months** unless upgraded to the Paid plan. S3 has no always-free allowance (pennies at this size). CloudFront has an always-free allowance (1 TB / 10M requests per month). Expected steady-state cost after upgrade: ~$0.01–0.05/month.
- **GitHub:** public repo, so Actions minutes are free. Scheduled workflows are auto-disabled after 60 days without repo activity.

## 6. Approaches considered

| # | Approach | Trade-offs |
|---|----------|------------|
| **1 (chosen)** | React + Vite + TypeScript SPA on **S3 + CloudFront**, Terraform, GitHub Actions deploy | Purest "no backend, RLS does security" demonstration. Teaches real AWS basics. Near-zero cost. Longer first-time AWS setup. |
| 2 | Same SPA on AWS Amplify Hosting | Fastest setup but teaches little AWS. Amplify is paid from credits, so it's not cheaper. |
| 3 | Next.js (SSR) on Amplify | Adds server code that blurs the "RLS enforces security" message. Harder on AWS. |

Ghost runner: **inside Supabase** (pg_cron → Edge Function) was chosen over AWS Lambda + EventBridge to keep all app logic on one platform.

The owner picked approach 1.

## 7. What the user sees

### 7.1 Landing page
A short pitch ("A team Kanban board that demonstrates Supabase Row Level Security"), plus:
- **Demo user buttons:** "Log in as Alice (owner)", "Bob (member)", "Victor (viewer)", "Eve (outsider)". One click, no signup.
- Regular **Sign up / Log in**: email + password, or GitHub.
- A link to the GitHub repo.

### 7.2 App
- **Teams list** → **Boards list** → **Board view** with columns ("To do / In progress / Done" by default) and draggable cards.
- **Card detail:** title, description, assignee, comments, attachments.
- **Team settings** (owner only): members and roles, create invite link, remove members.
- **Activity feed** on the board: who did what, including ghosts and denied ghost attempts.

### 7.3 RLS demo panel (always visible to demo users, optional for others)
- Shows the current user, their role in the current team, and a short "what you can do here" table derived from the role.
- **"Try forbidden actions" toggle:** when on, the UI no longer hides buttons the user isn't allowed to use. Clicking one sends the real request, and the panel shows what RLS did. This is the core learning experience. *(Builder's-check resolution, designer's call:)* RLS denies in two different ways, and the panel teaches both:
  - **Rejected with an error.** An INSERT, or an UPDATE failing `WITH CHECK`, returns Postgres error `42501`. The panel shows the code and message.
  - **Silently filtered.** A forbidden UPDATE, DELETE or SELECT affects or returns zero rows. Every write asks for the changed rows back (`.select()`), and "0 rows affected" is shown as "filtered out by RLS — you can't see/touch this row".
  - Postgres never names the blocking policy. The panel shows the *likely* policy (name + SQL) from a display-only map in the frontend, generated from the same source that feeds the README's RLS table. It carries no security logic.
- **Per-tab sessions:** in demo mode the auth session is stored in `sessionStorage`, so a visitor can open Alice in one tab and Eve in another and compare side by side.

### 7.4 Public boards
A board can be marked **public** (by the team **owner** only). Anyone, even logged out (`anon` role), can view it read-only via a share link. This demonstrates RLS for the `anon` role.

*(Designer's call)* An anonymous visitor sees the board, its columns, cards, comments, and the display names and avatars of card assignees and comment authors. They do **not** see attachments, the activity feed or team membership.

## 8. How it works

### 8.1 Data model (Postgres, `public` schema unless noted)

- `profiles`: `id` (= `auth.users.id`), `display_name`, `avatar_url`, `kind` (`regular` | `demo` | `ghost`). Created by a trigger on signup.
- `teams`: `id`, `name`, `created_by`, `is_demo` (bool).
- `team_members`: `team_id`, `user_id`, `role` (enum `owner` | `member` | `viewer`). PK (`team_id`, `user_id`).
- `team_invites`: `id`, `team_id`, `role`, `token` (random), `created_by`, `expires_at`, `used_at`.
- `boards`: `id`, `team_id`, `name`, `is_public` (bool).
- `columns`: `id`, `board_id`, `name`, `position`.
- `cards`: `id`, `board_id`, `column_id`, `title`, `description`, `position`, `assignee_id`, `created_by`, timestamps.
- `card_comments`: `id`, `card_id`, `author_id`, `body`, `created_at`.
- `activity_log`: `id`, `team_id`, `board_id`, `actor_id`, `action`, `details` (jsonb), `succeeded` (bool), `created_at`.
- Storage bucket `card-attachments` (private). Object path: `{team_id}/{card_id}/{filename}`. Size limit ~1 MB, image/PDF/text MIME types only.

Denormalising `team_id` onto child tables (columns, cards) is allowed if it makes policies simpler and faster. This is left to the builder.

### 8.2 RLS rules (the heart of the project)

Helper functions live in a non-exposed `private` schema, are `security definer` and `stable`, and have a fixed `search_path`. They avoid recursive policies on `team_members`:
- `private.is_team_member(team_id)`
- `private.team_role(team_id) returns role`
- `private.has_role_at_least(team_id, min_role)`

Policies use `(select auth.uid())` (per Supabase performance guidance).

| Resource | Read | Create | Update | Delete |
|---|---|---|---|---|
| teams | members | any authenticated user (becomes owner via trigger/RPC) | owner | owner |
| team_members | members of that team | owner (or via invite accept) | owner (can't demote the last owner) | owner; any user may remove *themselves* (except last owner) |
| team_invites | owner | owner | — | owner |
| boards | members; **anyone (anon too) if `is_public`** | member+ | member+ (only owner may change `is_public`) | owner |
| columns | same as board | member+ | member+ | owner |
| cards | same as board | member+ | member+ | owner, or member who created the card |
| card_comments | same as board | member+ (viewers are strictly read-only) | author only | author or owner |
| activity_log | members | **no direct inserts** (see below) | never | never |
| storage objects | members of `{team_id}` | member+ | — | owner or uploader |
| profiles | self + people sharing a team + anon/anyone for assignees/authors on public boards | trigger only | self | never |

**Activity log writes** *(designer's call)*: successful actions are logged by **database triggers** on cards, columns, comments and memberships, so they can't be forged. Denied attempts can't be logged by the denied statement itself, because it rolls back. They go through a `security definer` RPC `log_denied_attempt(board_id, action, details)`, which forces `actor_id = auth.uid()`, `succeeded = false`, and requires the caller to be a team member. Both ghosts and visitors using "Try forbidden actions" call it, so the feed shows everyone's denials.

`member+` means member or owner.

Each policy carries a SQL comment explaining it in plain English. The README mirrors this table.

### 8.3 Invites (Edge Function `accept-invite`)
The owner creates an invite and gets a link `/invite/{token}`. A logged-in user opens it, and the function validates the token (not expired, not used), inserts the membership, and marks the invite used. The function uses the service role **only** for this validated membership insert. That is the one legitimate privileged operation, and it is explained in the README.

### 8.4 Demo users and demo login
- Seeded accounts: **Alice** (owner of "Acme Demo Team"), **Bob** (member), **Victor** (viewer), **Eve** (outsider who owns her own "Eve's Side Project" team and is not in Acme).
- Demo passwords are **not** in the frontend bundle. Edge Function `demo-login` takes a demo user name, signs in server-side with passwords stored as function secrets, and returns the session.
- Hijack protection: enable Supabase "secure password change" and "secure email change" (both need confirmation the demo inbox can't provide). The daily reset also restores demo account credentials. Any further hardening is left to the builder, as long as the anti-goal in §4 holds.

### 8.5 Ghost users
- Seeded ghosts: **Dan** (member of Acme) and **Olena** (viewer of Acme).
- pg_cron runs every **~3 minutes** and calls Edge Function `ghost-tick` via `pg_net` with a shared secret header.
- `ghost-tick` picks a ghost and a weighted-random action: move a card, create a card, add a comment, edit a title. It signs in **as that ghost** and performs the action through the normal API, so RLS applies.
- Olena (viewer) sometimes attempts an edit. RLS filters it (0 rows updated), and the ghost records it via `log_denied_attempt`. The feed shows "Olena tried to move a card — denied by RLS".
- Ghosts keep the board tidy: they cap the number of cards they create and archive or delete their own oldest ones.
- Ghosts only act on the demo team.

### 8.6 Daily demo reset
- pg_cron runs once a day (~03:00 UTC) and calls Edge Function `reset-demo`.
- It deletes and reseeds all `is_demo` teams' data, deletes demo attachments **through the Storage API** (direct deletes from `storage.objects` are blocked by Supabase), and restores demo and ghost credentials and profiles.
- Data of real (non-demo) users is never touched.
- **Demo guard** *(owner's decision)*: a separate, clearly labelled trigger set (not part of the RLS policies) protects the *skeleton* of `is_demo` teams. On those teams it is impossible to delete the team, delete boards, change membership or roles, or create invites. Cards, columns, comments and attachments stay freely editable within RLS, and the daily reset cleans them. The guard keys on `teams.is_demo`, so it applies to anyone acting on a demo team. It never affects regular users' own teams, where only the RLS rules apply. The README explains why the guard exists and that it sits outside RLS.
- *(Designer's call)* Any team created by a demo user is automatically `is_demo = true` (set by trigger), so the reset wipes it too and demo-created data never piles up.
- Seed content is defined in one place (a seed module or SQL) and reused by local dev and the reset.

### 8.7 Realtime
The board view subscribes to Postgres Changes on `cards`, `columns`, `card_comments` and `activity_log` for the open board. Realtime enforces RLS, so Eve never receives Acme events. The README calls this out as part of the demo.

### 8.8 Frontend
- React + Vite + TypeScript, `@supabase/supabase-js`, generated DB types (`supabase gen types`).
- Uses only the **anon** key.
- Router, state/query library, drag-and-drop and styling libraries are the builder's call.

### 8.9 Repo layout (indicative)
```
supabase/          migrations, seed, tests (pgTAP), functions/
web/               React app
infra/             Terraform (AWS)
.github/workflows/ CI and deploy
docs/              specs, plans, RLS explainer
```

### 8.10 AWS infrastructure (Terraform)
- Private S3 bucket + CloudFront distribution with Origin Access Control. SPA fallback (403/404 → `/index.html`). HTTPS on the default `*.cloudfront.net` domain.
- **AWS Budgets** alert at $1/month to the owner's email.
- **GitHub OIDC** identity provider + an IAM role scoped to "sync this bucket + invalidate this distribution". No long-lived AWS keys in GitHub.
- Terraform state in a small S3 bucket using native S3 locking (Terraform ≥ 1.10). Bootstrapping that bucket is a documented manual step.
- Nothing billable beyond S3 storage and requests.

### 8.11 CI/CD (GitHub Actions)
- **On PR / push:** lint, type-check, frontend tests, and **RLS tests** (`supabase start` + `supabase test db` in the runner).
- **On push to `main`:**
  1. `supabase db push` and `supabase functions deploy` to the Supabase project.
  2. Build the web app and sync it to S3.
  3. Invalidate CloudFront.
- **Keep-alive:** a daily scheduled workflow makes a lightweight real request to Supabase, as insurance against the 7-day pause. Its 60-day auto-disable caveat is documented.
- Secrets: Supabase access token, project ref, DB password, anon key/URL, AWS role ARN.

### 8.12 Testing
- **pgTAP RLS tests are the priority.** For every table and role (anon, owner, member, viewer, outsider), assert allowed operations succeed and forbidden ones fail or return zero rows. Include storage policies and the public-board case.
- Edge Function tests for `accept-invite` (expired/used token), `demo-login` (unknown user) and `ghost-tick` (viewer denial is logged).
- A light set of frontend tests (component or E2E at the builder's choice) covering demo login and the "try forbidden actions" flow.

### 8.13 Manual setup (owner does these, documented in README)
1. Create an AWS account (Free plan) and later upgrade to Paid before the 6-month mark.
2. Create a Supabase project (free) and enable pg_cron and pg_net.
3. Create a GitHub OAuth app for Supabase auth.
4. Bootstrap the Terraform state bucket and run `terraform apply` once locally.
5. Add GitHub Actions secrets.

## 9. Free-tier budget check

| Item | Expected usage | Limit |
|---|---|---|
| Ghost Edge Function calls | ~43k/month (every minute) | 500k |
| Other Edge Function calls | low thousands | — |
| DB size | < 50 MB (reset daily) | 500 MB |
| Storage | < 100 MB (1 MB cap, reset daily) | 1 GB |
| Realtime connections | handful | 200 concurrent peak |
| Realtime messages | ~0.2M/month from ghosts (start, 1 to 3 beats and end per tick, about 4 per minute, plus a few per visitor) | 2M/month (also 100 messages/s) |
| CloudFront | ≪ 1 GB/month | 1 TB always free |
| S3 | few MB | pennies (credits, then Paid plan) |

Realtime quotas confirmed on 2026-12-16 from https://supabase.com/pricing (200 concurrent peak connections, 2 million messages per month on the Free plan) and https://supabase.com/docs/guides/realtime/limits (200 concurrent connections, 100 messages per second). Each delivered copy of a broadcast counts as a message, so viewers multiply the ghost traffic; with a handful of viewers the total stays well under the quota.

## 10. Suggested build order (for the plan)

1. Schema + RLS + pgTAP tests (local Supabase).
2. Core frontend: auth, teams, boards, cards.
3. Realtime + Storage attachments + invites.
4. Demo mode: demo login, RLS panel, try-forbidden toggle, per-tab sessions, public boards.
5. Ghosts + daily reset + keep-alive.
6. AWS Terraform + CI/CD.
7. README / RLS explainer polish.

## 11. Left to the builder

- Frontend libraries (router, data fetching, drag-and-drop, styling) and UI look.
- Exact ghost action weights, timing jitter and the card cap.
- Whether to denormalise `team_id` onto child tables.
- Card ordering scheme (`position` as float, lexorank, etc.).
- Frontend test tooling.
- Further demo-account hardening beyond §8.4.
