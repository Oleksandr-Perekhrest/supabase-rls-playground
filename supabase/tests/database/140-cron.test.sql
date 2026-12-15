begin;
select plan(12);

-- rolled back with the test, so a developer's local Vault config survives
delete from vault.secrets where name in ('edge_functions_url', 'cron_secret');

select has_extension('pg_cron');
select has_extension('pg_net');
select is((select schedule || ' ' || command from cron.job where jobname = 'ghost-tick'),
  '*/3 * * * * select private.invoke_edge_function(''ghost-tick'')');
select is((select schedule from cron.job where jobname = 'reset-demo'), '1 3 * * *');
select is((select schedule from cron.job where jobname = 'purge-cron-history'), '30 3 * * *');
select is(private.invoke_edge_function('ghost-tick'), null::bigint, 'no config: nothing sent');
select set_config('t.before', (select count(*)::text from net.http_request_queue), true);
select vault.create_secret('http://kong:8000/functions/v1/', 'edge_functions_url');
select vault.create_secret('secret-140', 'cron_secret');
select set_config('t.req', private.invoke_edge_function('reset-demo')::text, true);
select isnt(current_setting('t.req'), '', 'configured: request queued');
select is((select method::text || ' ' || url || ' ' || (headers->>'x-cron-secret') from net.http_request_queue where id = current_setting('t.req')::bigint),
  'POST http://kong:8000/functions/v1/reset-demo secret-140');
select is((select count(*)::text from net.http_request_queue), (current_setting('t.before')::int + 1)::text, 'exactly one request queued');
select throws_ok($$ select private.invoke_edge_function('accept-invite') $$, '22023', null, 'allow-list');
select ok(not has_function_privilege('authenticated', 'private.invoke_edge_function(text)', 'execute'));
select ok(not has_function_privilege('anon', 'private.invoke_edge_function(text)', 'execute'));

select * from finish();
rollback;
