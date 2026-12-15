#!/usr/bin/env bash
# Makes one lightweight real request (a database query through PostgREST) so the hosted
# Supabase free project does not get paused for inactivity.
# Env: SUPABASE_URL, SUPABASE_ANON_KEY. Skips with a warning (exit 0) while either is unset.
set -euo pipefail

if [ -z "${SUPABASE_URL:-}" ] || [ -z "${SUPABASE_ANON_KEY:-}" ]; then
  echo "::warning::keep-alive skipped: SUPABASE_URL / SUPABASE_ANON_KEY secrets are not set"
  exit 0
fi

curl -fsS --max-time 30 -X POST "${SUPABASE_URL%/}/rest/v1/rpc/demo_public_board_id" \
  -H "apikey: $SUPABASE_ANON_KEY" \
  -H "Content-Type: application/json" \
  -d '{}'
echo
echo "keep-alive ok"
