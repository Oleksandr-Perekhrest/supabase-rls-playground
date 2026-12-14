#!/usr/bin/env bash
# Writes supabase/functions/.env (gitignored) with the secrets the local Edge Functions read.
# Run it BEFORE `supabase start`: the CLI loads this file into the edge runtime on start.
# The value is the dev-only demo password, already public in supabase/seed.sql and the README.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"

cat > supabase/functions/.env <<'ENV'
DEMO_PASSWORD=local-dev-password
ENV

echo "Wrote supabase/functions/.env"
