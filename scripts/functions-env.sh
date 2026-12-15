#!/usr/bin/env bash
# Writes supabase/functions/.env (gitignored) with the secrets the local Edge Functions read.
# Run it BEFORE `supabase start`: the CLI loads this file into the edge runtime on start.
# The values are dev-only: the demo password (already public in supabase/seed.sql and the README)
# and the cron shared secret.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"

cat > supabase/functions/.env <<'ENV'
DEMO_PASSWORD=local-dev-password
CRON_SECRET=local-cron-secret
ENV

echo "Wrote supabase/functions/.env"
