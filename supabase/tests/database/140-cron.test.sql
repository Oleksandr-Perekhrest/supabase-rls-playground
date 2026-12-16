begin;
select plan(17);

-- rolled back with the test, so a developer's local Vault config survives
delete from vault.secrets where name in ('edge_functions_url', 'cron_secret');

select has_extension('pg_cron');
select has_extension('pg_net');
select is((select schedule || ' ' || command from cron.job where jobname = 'ghost-tick'),
  '* * * * * select private.invoke_edge_function(''ghost-tick'') where private.ghost_tick_due(now())');
select is((select schedule from cron.job where jobname = 'reset-demo'), '1 3 * * *');
select is((select schedule from cron.job where jobname = 'purge-cron-history'), '30 3 * * *');
select is(private.invoke_edge_function('ghost-tick'), null::bigint, 'no config: nothing sent');
select vault.create_secret('http://kong:8000/functions/v1/', 'edge_functions_url');
select vault.create_secret('secret-140', 'cron_secret');
select set_config('t.req', private.invoke_edge_function('reset-demo')::text, true);
select isnt(current_setting('t.req'), '', 'configured: request queued');
select is((select method::text || ' ' || url || ' ' || (headers->>'x-cron-secret') from net.http_request_queue where id = current_setting('t.req')::bigint),
  'POST http://kong:8000/functions/v1/reset-demo secret-140');
select throws_ok($$ select private.invoke_edge_function('accept-invite') $$, '22023', null, 'allow-list');
select ok(not has_function_privilege('authenticated', 'private.invoke_edge_function(text)', 'execute'));
select ok(not has_function_privilege('anon', 'private.invoke_edge_function(text)', 'execute'));

select is(private.ghost_tick_due('2026-12-16 02:59:59+00'), true, 'tick at 02:59 UTC');
select is(private.ghost_tick_due('2026-12-16 03:00:00+00'), false, 'no tick at 03:00 UTC');
select is(private.ghost_tick_due('2026-12-16 03:01:30+00'), false, 'no tick during the 03:01 reset');
select is(private.ghost_tick_due('2026-12-16 03:02:59+00'), false, 'no tick at 03:02 UTC');
select is(private.ghost_tick_due('2026-12-16 03:03:00+00'), true, 'ticks resume at 03:03 UTC');
set local time zone 'Europe/Kyiv';
select is(private.ghost_tick_due('2026-12-16 05:01:00+02'), false, 'evaluated in UTC, not session time zone');
reset time zone;

select * from finish();
rollback;
