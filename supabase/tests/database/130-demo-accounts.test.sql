begin;
select plan(36);

-- The local seed already created demo users and teams; clear them inside this rolled-back transaction.
delete from teams;
delete from auth.users where raw_app_meta_data ? 'demo_key';

-- provisioning from nothing
select throws_ok($$ select private.restore_demo_accounts(null) $$, '22023', null, 'password required');
select lives_ok($$ select private.restore_demo_accounts('pw-130-a') $$, 'provisions from nothing');
select is((select count(*)::int from auth.users where email like '%@demo.local'), 6, 'six demo accounts');
select is((select count(*)::int from auth.identities i join auth.users u on u.id = i.user_id
           where u.email like '%@demo.local' and i.provider = 'email'), 6, 'six email identities');
select is((select string_agg(display_name || ':' || kind, ',' order by demo_key) from profiles where demo_key is not null),
  'Alice:demo,Bob:demo,Dan:ghost,Eve:demo,Olena:ghost,Victor:demo', 'profiles created by the signup trigger');
select ok((select encrypted_password like '$2a$10$%' and extensions.crypt('pw-130-a', encrypted_password) = encrypted_password
           from auth.users where email = 'alice@demo.local'), 'cost-10 hash of the password');
select lives_ok($$ select private.seed_demo_data() $$, 'seed works on provisioned accounts');

-- vandalise alice, then restore
select set_config('t.alice', (select id::text from auth.users where email = 'alice@demo.local'), true);
update auth.users set email = 'mallory@test.local', encrypted_password = '', phone = '123', email_change = 'm@test.local',
  raw_user_meta_data = '{"display_name":"Hacked"}', banned_until = now() + interval '1 year'
  where id = current_setting('t.alice')::uuid;
update auth.identities set identity_data = identity_data || '{"email":"x@test.local"}'
  where user_id = current_setting('t.alice')::uuid and provider = 'email';
insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at)
  values (gen_random_uuid(), current_setting('t.alice')::uuid, 'vandal', 'totp', 'verified', now(), now());
insert into auth.one_time_tokens (id, user_id, token_type, token_hash, relates_to)
  values (gen_random_uuid(), current_setting('t.alice')::uuid, 'recovery_token', 'hash-130', 'mallory@test.local');
insert into auth.webauthn_credentials (user_id, credential_id, public_key)
  values (current_setting('t.alice')::uuid, '\x0130'::bytea, '\x0130'::bytea);
update profiles set display_name = 'Hacked', avatar_url = 'https://example.com/x.png' where id = current_setting('t.alice')::uuid;
insert into auth.identities (id, user_id, provider, provider_id, identity_data, created_at, updated_at)
  values (gen_random_uuid(), current_setting('t.alice')::uuid, 'github', 'gh-1', '{}', now(), now());
insert into auth.sessions (id, user_id, created_at, updated_at) values
  (gen_random_uuid(), current_setting('t.alice')::uuid, now() - interval '3 days', now() - interval '2 days'),
  (gen_random_uuid(), current_setting('t.alice')::uuid, now(), now());
insert into auth.sessions (id, user_id, created_at, updated_at, refreshed_at) values
  (gen_random_uuid(), current_setting('t.alice')::uuid, now() - interval '3 days', now() - interval '3 days', (now() - interval '1 hour') at time zone 'UTC');
select lives_ok($$ select private.restore_demo_accounts('pw-130-a') $$, 'restores');
select is((select count(*)::int from auth.users where raw_app_meta_data->>'demo_key' = 'alice'), 1, 'no duplicate alice');
select is((select email || '|' || coalesce(phone, '') || '|' || email_change || '|' || (raw_user_meta_data->>'display_name')
           from auth.users where id = current_setting('t.alice')::uuid), 'alice@demo.local|||Alice', 'email, phone, metadata restored');
select ok((select extensions.crypt('pw-130-a', encrypted_password) = encrypted_password from auth.users where id = current_setting('t.alice')::uuid),
  'password restored');
select is((select display_name || '|' || coalesce(avatar_url, '') from profiles where id = current_setting('t.alice')::uuid), 'Alice|',
  'profile restored');
select is((select array_agg(provider)::text from auth.identities where user_id = current_setting('t.alice')::uuid), '{email}',
  'only the email identity remains');
select is((select count(*)::int from auth.sessions where user_id = current_setting('t.alice')::uuid), 2,
  'only the idle session is gone (refreshed one survives)');
select is((select count(*)::int from auth.mfa_factors where user_id = current_setting('t.alice')::uuid), 0, 'mfa factors removed');
select is((select count(*)::int from auth.one_time_tokens where user_id = current_setting('t.alice')::uuid), 0, 'one-time tokens removed');
select is((select count(*)::int from auth.webauthn_credentials where user_id = current_setting('t.alice')::uuid), 0, 'passkeys removed');
select is((select banned_until from auth.users where id = current_setting('t.alice')::uuid), null, 'ban lifted');
select is((select identity_data->>'email' from auth.identities where user_id = current_setting('t.alice')::uuid and provider = 'email'),
  'alice@demo.local', 'identity email restored');

-- a lost demo_key is recovered by email, not duplicated
update auth.users set raw_app_meta_data = raw_app_meta_data - 'demo_key' where id = current_setting('t.alice')::uuid;
select private.restore_demo_accounts('pw-130-a');
select is((select count(*)::int from auth.users where raw_app_meta_data->>'demo_key' = 'alice'), 1, 'demo_key restored, one alice');
select is((select id::text || '|' || email from auth.users where raw_app_meta_data->>'demo_key' = 'alice'),
  current_setting('t.alice') || '|alice@demo.local', 'same alice id and email');

-- a malformed hash does not abort the restore
update auth.users set encrypted_password = '$2a$10$short' where id = current_setting('t.alice')::uuid;
select lives_ok($$ select private.restore_demo_accounts('pw-130-a') $$, 'malformed hash is replaced, not fatal');
select ok((select extensions.crypt('pw-130-a', encrypted_password) = encrypted_password from auth.users where id = current_setting('t.alice')::uuid),
  'malformed hash replaced');

-- a matching hash is left alone
select set_config('t.hash', (select encrypted_password from auth.users where id = current_setting('t.alice')::uuid), true);
select private.restore_demo_accounts('pw-130-a');
select is((select encrypted_password::text from auth.users where id = current_setting('t.alice')::uuid), current_setting('t.hash'),
  'matching hash unchanged');

-- a regular user's old session survives
select tests.create_user('reg130');
insert into auth.sessions (id, user_id, created_at, updated_at)
  values (gen_random_uuid(), tests.get_user_id('reg130'), now() - interval '3 days', now() - interval '3 days');
select private.restore_demo_accounts('pw-130-a');
select is((select count(*)::int from auth.sessions where user_id = tests.get_user_id('reg130')), 1, 'regular session untouched');

-- attachment paths: everything outside regular teams' folders
insert into teams (name, created_by) values ('Reg 130', tests.get_user_id('reg130'));
select set_config('t.p_a', tests.id_of('teams', 'Acme Demo Team') || '/' || gen_random_uuid() || '/a.txt', true);
select set_config('t.p_b', tests.id_of('teams', 'Reg 130') || '/' || gen_random_uuid() || '/b.txt', true);
select set_config('t.p_c', gen_random_uuid() || '/' || gen_random_uuid() || '/c.txt', true);
select set_config('t.p_d', 'not-a-uuid/x/d.txt', true);
insert into storage.objects (bucket_id, name, owner_id) values
  ('card-attachments', current_setting('t.p_a'), tests.get_user_id('reg130')::text),
  ('card-attachments', current_setting('t.p_b'), tests.get_user_id('reg130')::text),
  ('card-attachments', current_setting('t.p_c'), tests.get_user_id('reg130')::text),
  ('card-attachments', current_setting('t.p_d'), tests.get_user_id('reg130')::text);
select is(
  array(select p from demo_attachment_paths() p
        where p = any(array[current_setting('t.p_a'), current_setting('t.p_b'), current_setting('t.p_c'), current_setting('t.p_d')])
        order by 1),
  array(select unnest(array[current_setting('t.p_a'), current_setting('t.p_c'), current_setting('t.p_d')]) order by 1),
  'demo, orphaned and malformed paths, not the regular team');

-- grants
select ok(has_function_privilege('service_role', 'public.demo_attachment_paths()', 'execute'), 'service_role can list demo paths');
select ok(not has_function_privilege('anon', 'public.demo_attachment_paths()', 'execute'), 'anon cannot list demo paths');
select ok(not has_function_privilege('authenticated', 'public.demo_attachment_paths()', 'execute'), 'authenticated cannot list demo paths');
select ok(has_function_privilege('service_role', 'public.reset_demo(text)', 'execute'), 'service_role can reset');
select ok(not has_function_privilege('anon', 'public.reset_demo(text)', 'execute'), 'anon cannot reset');
select ok(not has_function_privilege('authenticated', 'public.reset_demo(text)', 'execute'), 'authenticated cannot reset');
select ok(not has_function_privilege('authenticated', 'private.restore_demo_accounts(text)', 'execute'),
  'authenticated cannot restore accounts');

-- reset_demo: accounts and data
select lives_ok($$ select public.reset_demo('pw-130-b') $$, 'reset_demo runs');
select is((select count(*)::int from teams where name = 'Acme Demo Team'), 1, 'Acme Demo Team exists once');
select ok((select extensions.crypt('pw-130-b', encrypted_password) = encrypted_password from auth.users where id = current_setting('t.alice')::uuid),
  'reset_demo sets the new password');

select * from finish();
rollback;
