#!/usr/bin/env bash
# Type-checks every Edge Function with deno. Run from anywhere; needs deno on PATH.
# Local: docker run --rm -v "$PWD:/app" -w /app denoland/deno:2.9.9 bash scripts/check-functions.sh
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$root"

for entry in supabase/functions/*/index.ts; do
  dir="$(dirname "$entry")"
  [ "$(basename "$dir")" = "_shared" ] && continue
  echo "deno check $dir"
  # --no-lock: otherwise deno writes a v5 deno.lock into each function directory.
  deno check --no-lock --config "$dir/deno.json" "$entry"
done
