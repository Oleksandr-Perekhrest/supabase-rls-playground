-- Cron schedules for the ghosts and the daily reset.
--
-- pg_cron runs SQL; the SQL calls private.invoke_edge_function, which sends a pg_net POST to an
-- Edge Function. The functions URL and the shared secret live in Supabase Vault, not here: one
-- migration then serves local dev and the hosted project, and no secret ever lands in git.
-- With no Vault config (local dev by default, a fresh hosted project) the function sends nothing
-- and returns null, so cron firing before anyone configured it is a quiet no-op, not an error.

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;

-- Note: Supabase's event trigger grants anon/authenticated access to pg_net's tables and
-- functions in schema `net`, owned by supabase_admin. Migrations run as postgres, which cannot
-- revoke those grants (REVOKE only warns "no privileges could be revoked"), so none are attempted.
-- The exposure is limited because `net` is not in the API's exposed schemas (config api.schemas),
-- so PostgREST clients cannot reach the queue that briefly holds x-cron-secret.

create or replace function private.invoke_edge_function(p_name text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  if p_name is null or p_name not in ('ghost-tick', 'reset-demo') then
    raise exception 'invoke_edge_function: unknown function' using errcode = '22023';
  end if;

  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'edge_functions_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'cron_secret';
  if v_url is null or v_secret is null then
    return null;
  end if;

  return net.http_post(
    url := rtrim(v_url, '/') || '/' || p_name,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
end;
$$;

revoke execute on function private.invoke_edge_function(text) from public, anon, authenticated;

select cron.schedule('ghost-tick', '*/3 * * * *', $$select private.invoke_edge_function('ghost-tick')$$);
-- minute 1: off the */3 ghost minute, so a tick does not race the reset
select cron.schedule('reset-demo', '1 3 * * *', $$select private.invoke_edge_function('reset-demo')$$);
select cron.schedule('purge-cron-history', '30 3 * * *',
  $$delete from cron.job_run_details where end_time < now() - interval '7 days'$$);
