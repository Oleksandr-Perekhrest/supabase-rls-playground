#!/usr/bin/env bash
# Turns the cron -> Edge Function calls on or off in the local database by writing or removing
# the Vault config (edge_functions_url, cron_secret). Needs `supabase start` and, for `on`,
# CRON_SECRET in supabase/functions/.env (written by ./scripts/functions-env.sh).
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"

container=supabase_db_supabase-rls-playground
psql_run() { docker exec -i "$container" psql -U postgres -qAt -v ON_ERROR_STOP=1 "$@"; }

case "${1:-}" in
  on)
    secret="$(grep -E '^CRON_SECRET=' supabase/functions/.env 2>/dev/null | head -1 | cut -d= -f2- || true)"
    if [ -z "$secret" ]; then
      echo "local-cron.sh: CRON_SECRET missing in supabase/functions/.env. Run ./scripts/functions-env.sh" >&2
      exit 1
    fi
    psql_run -v secret="$secret" -v url="http://kong:8000/functions/v1" <<'SQL'
-- update when present, create when absent (update_secret returns void, create_secret a uuid)
select vault.update_secret(id, :'url', 'edge_functions_url') from vault.secrets where name = 'edge_functions_url';
select vault.create_secret(:'url', 'edge_functions_url')
  where not exists (select 1 from vault.secrets where name = 'edge_functions_url');
select vault.update_secret(id, :'secret', 'cron_secret') from vault.secrets where name = 'cron_secret';
select vault.create_secret(:'secret', 'cron_secret')
  where not exists (select 1 from vault.secrets where name = 'cron_secret');
SQL
    echo "Local cron on: ghosts tick every 3 minutes, reset runs daily at 03:01 UTC."
    ;;
  off)
    psql_run -c "delete from vault.secrets where name in ('edge_functions_url', 'cron_secret')"
    echo "Local cron off."
    ;;
  *)
    echo "usage: ./scripts/local-cron.sh on|off" >&2
    exit 1
    ;;
esac
