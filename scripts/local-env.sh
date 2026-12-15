#!/usr/bin/env bash
# Writes web/.env.local (app) and web/.env.test.local (integration/E2E tests) from the running
# local Supabase stack. Run from anywhere after `supabase start`.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"

status="$(supabase status -o env)"
get() { printf '%s\n' "$status" | grep "^$1=" | head -n1 | cut -d= -f2- | tr -d '"'; }

api_url="$(get API_URL)"
# CLI 3.6 prints both the legacy JWT keys and the new publishable/secret keys.
# Prefer the legacy JWT keys while they exist, fall back to the new ones.
anon_key="$(get ANON_KEY)"; [ -n "$anon_key" ] || anon_key="$(get PUBLISHABLE_KEY)"
service_key="$(get SERVICE_ROLE_KEY)"; [ -n "$service_key" ] || service_key="$(get SECRET_KEY)"

if [ -z "$api_url" ] || [ -z "$anon_key" ] || [ -z "$service_key" ]; then
  echo "local-env.sh: could not read API_URL / anon key / service key from 'supabase status'. Is the stack running?" >&2
  exit 1
fi

# The cron shared secret the Edge Functions read (written by scripts/functions-env.sh).
cron_secret="$(grep -E '^CRON_SECRET=' supabase/functions/.env 2>/dev/null | head -1 | cut -d= -f2- || true)"
if [ -z "$cron_secret" ]; then
  echo "local-env.sh: CRON_SECRET missing in supabase/functions/.env. Run ./scripts/functions-env.sh, then restart the stack (supabase stop && supabase start) so the Edge Functions load it." >&2
  exit 1
fi

cat > web/.env.local <<ENV
VITE_SUPABASE_URL=$api_url
VITE_SUPABASE_ANON_KEY=$anon_key
ENV

cat > web/.env.test.local <<ENV
VITE_SUPABASE_URL=$api_url
VITE_SUPABASE_ANON_KEY=$anon_key
SUPABASE_SERVICE_ROLE_KEY=$service_key
CRON_SECRET=$cron_secret
ENV

echo "Wrote web/.env.local and web/.env.test.local"
