#!/usr/bin/env bash
# Brings the local Supabase stack up and writes the env files the web app reads.
# Safe to re-run: it reuses a running stack and only restarts it when it has to.
# Used by `npm run dev:local` in web/.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"

if ! docker info >/dev/null 2>&1; then
  echo "dev-stack.sh: Docker is not running. Start Docker Desktop and try again." >&2
  exit 1
fi

# The Edge Functions read supabase/functions/.env only when the stack starts.
had_functions_env=true
[ -f supabase/functions/.env ] || had_functions_env=false
./scripts/functions-env.sh

supabase start

# A stack that was already running without the functions env, or with a container that died
# (e.g. the edge runtime exits when Docker was still booting), needs a full restart.
# Capture first: under pipefail, `grep -q` quitting early can fail the pipe and skip the restart.
status="$(supabase status 2>&1 || true)"
if ! $had_functions_env || grep -q 'Stopped services' <<<"$status"; then
  echo "dev-stack.sh: restarting the stack (missing functions env or stopped services)"
  supabase stop
  supabase start
fi

./scripts/local-env.sh
