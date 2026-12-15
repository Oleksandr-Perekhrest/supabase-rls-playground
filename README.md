# supabase-rls-playground

A team Kanban board that demonstrates Supabase Row Level Security.

## Local development

Requirements: Docker, the [Supabase CLI](https://supabase.com/docs/guides/cli) (3.6), Node 24.

```sh
./scripts/functions-env.sh      # writes supabase/functions/.env (DEMO_PASSWORD, CRON_SECRET for the Edge Functions)
supabase start                # local Postgres, Auth, Storage, Realtime, Edge Functions
./scripts/local-env.sh        # writes web/.env.local and web/.env.test.local from `supabase status`
cd web && npm ci && npm run dev   # http://127.0.0.1:3000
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
