#!/usr/bin/env bash
# Smoke test for a deployed (or local) stack. Prints "ok <name>" or "FAIL <name>: <detail>"
# per check and exits 1 if any failed. Never prints response bodies of authenticated calls.
# Env: SITE_URL, SUPABASE_URL, SUPABASE_ANON_KEY.
set -euo pipefail

: "${SITE_URL:?SITE_URL is not set}"
: "${SUPABASE_URL:?SUPABASE_URL is not set}"
: "${SUPABASE_ANON_KEY:?SUPABASE_ANON_KEY is not set}"
site="${SITE_URL%/}"
api="${SUPABASE_URL%/}"

failed=0
body="$(mktemp)"
headers="$(mktemp)"
trap 'rm -f "$body" "$headers"' EXIT

pass() { echo "ok $1"; }
fail() { echo "FAIL $1: $2"; failed=1; }

# Runs curl, stores the body and headers in temp files, prints the HTTP status ("000" on error).
req() {
  curl -sS --max-time 30 -o "$body" -D "$headers" -w '%{http_code}' "$@" 2>/dev/null || true
}

check_page() {
  local name=$1 url=$2 status
  status="$(req "$url")"
  if [ "$status" != "200" ]; then
    fail "$name" "HTTP $status"
  elif ! grep -qF '<div id="root">' "$body"; then
    fail "$name" 'body has no <div id="root">'
  else
    pass "$name"
  fi
}

check_page site "$site/"
check_page spa-fallback "$site/teams/00000000-0000-0000-0000-000000000000"

status="$(req -X POST "$api/rest/v1/rpc/demo_public_board_id" \
  -H "apikey: $SUPABASE_ANON_KEY" -H "Content-Type: application/json" -d '{}')"
if [ "$status" != "200" ]; then
  fail public-board "HTTP $status"
elif ! grep -Eq '^"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"$' "$body"; then
  fail public-board "response is not a quoted uuid (demo data missing?)"
else
  pass public-board
fi

status="$(req -X POST "$api/functions/v1/demo-login" \
  -H "apikey: $SUPABASE_ANON_KEY" -H "Content-Type: application/json" -d '{"user":"alice"}')"
if [ "$status" != "200" ]; then
  fail demo-login "HTTP $status"
elif ! grep -qF '"access_token"' "$body"; then
  fail demo-login "response has no access_token"
else
  pass demo-login
fi

status="$(req -X OPTIONS "$api/functions/v1/accept-invite" \
  -H "Origin: $site" -H "Access-Control-Request-Method: POST")"
if [ "$status" != "200" ] && [ "$status" != "204" ]; then
  fail accept-invite-cors "preflight HTTP $status"
elif ! grep -qi '^access-control-allow-origin:' "$headers"; then
  fail accept-invite-cors "no Access-Control-Allow-Origin header"
else
  pass accept-invite-cors
fi

status="$(req -X POST "$api/functions/v1/ghost-tick" \
  -H "apikey: $SUPABASE_ANON_KEY" -H "Content-Type: application/json" -d '{}')"
if [ "$status" = "401" ]; then
  pass cron-guard
else
  fail cron-guard "expected 401 without x-cron-secret, got HTTP $status"
fi

exit "$failed"
