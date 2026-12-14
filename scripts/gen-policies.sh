#!/usr/bin/env bash
# Writes web/src/lib/policies.generated.json from pg_policy in the running local database.
# Run from anywhere after `supabase start` (npm runs it from web/).
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"

container=supabase_db_supabase-rls-playground
if ! docker ps --format '{{.Names}}' | grep -qx "$container"; then
  echo "gen-policies.sh: container $container is not running. Run 'supabase start' first." >&2
  exit 1
fi

query="select coalesce(json_agg(p order by p.schema, p.\"table\", p.command, p.name), '[]'::json) from (
  select pol.polname as name,
         n.nspname as schema,
         c.relname as \"table\",
         case pol.polcmd when 'r' then 'select' when 'a' then 'insert' when 'w' then 'update' when 'd' then 'delete' else 'all' end as command,
         case when pol.polroles = '{0}' then array['public']
              else (select array_agg(r.rolname::text order by r.rolname) from pg_roles r where r.oid = any(pol.polroles)) end as roles,
         pg_get_expr(pol.polqual, pol.polrelid) as \"using\",
         pg_get_expr(pol.polwithcheck, pol.polrelid) as \"check\",
         obj_description(pol.oid, 'pg_policy') as comment
  from pg_policy pol
  join pg_class c on c.oid = pol.polrelid
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' or (n.nspname = 'storage' and pol.polname like 'card_attachments%')
) p"

docker exec -i "$container" psql -U postgres -At -c "$query" \
  | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>process.stdout.write(JSON.stringify(JSON.parse(s),null,2)+"\n"))' \
  > web/src/lib/policies.generated.json.tmp
mv web/src/lib/policies.generated.json.tmp web/src/lib/policies.generated.json
echo "Wrote web/src/lib/policies.generated.json"
