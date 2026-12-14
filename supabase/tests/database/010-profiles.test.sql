begin;
select plan(16);
select tests.create_user('carol');
select is((select kind::text from profiles where id = tests.get_user_id('carol')), 'regular', 'new user gets regular profile');
-- user_metadata cannot elevate kind
insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data)
  values (gen_random_uuid(), 'sneaky@test.local', '{"kind":"demo"}', '{}');
select is((select kind::text from profiles p join auth.users u on u.id = p.id where u.email = 'sneaky@test.local'), 'regular', 'user_metadata kind is ignored');
select tests.create_user('zed', 'ghost');
select is((select demo_key from profiles where id = tests.get_user_id('zed')), 'zed', 'app_metadata demo_key is stored');
select tests.authenticate_as('carol');
select throws_ok($$ update profiles set kind = 'demo' where id = (select auth.uid()) $$, '42501', null, 'cannot update own kind (column privilege)');
select lives_ok($$ update profiles set display_name = 'Carol' where id = (select auth.uid()) $$, 'can update own display_name');

-- visibility
select tests.clear_authentication();
select tests.create_user('bob');
select tests.create_user('eve');
select tests.create_user('alice');
select tests.authenticate_as('alice');
insert into teams (name) values ('P-Team');
select set_config('test.pteam', (select id::text from teams where name = 'P-Team'), true);
select tests.authenticate_as('eve');
select is((select count(*) from profiles where id = tests.get_user_id('bob')), 0::bigint, 'eve cannot see bob profile without a shared team');
select tests.authenticate_as('alice');
insert into team_members (team_id, user_id, role) values (current_setting('test.pteam')::uuid, tests.get_user_id('bob'), 'member');
select tests.authenticate_as('bob');
select is((select count(*) from profiles where id = tests.get_user_id('alice')), 1::bigint, 'bob sees alice after sharing a team');
select tests.authenticate_as('carol');
with u as (update profiles set display_name = 'Carol2' where id = (select auth.uid()) returning 1)
select is((select count(*) from u), 1::bigint, 'carol update changes 1 row');

-- payload caps
select tests.authenticate_as('carol');
select throws_ok($$ update profiles set display_name = '' where id = (select auth.uid()) $$, '23514', null, 'empty display_name rejected');
select throws_ok($$ update profiles set display_name = repeat('a', 81) where id = (select auth.uid()) $$, '23514', null, 'overlong display_name rejected');
select throws_ok($$ update profiles set avatar_url = repeat('a', 501) where id = (select auth.uid()) $$, '23514', null, 'overlong avatar_url rejected');
select lives_ok($$ update profiles set avatar_url = null where id = (select auth.uid()) $$, 'null avatar_url allowed');

-- handle_new_user metadata fallbacks (as postgres)
select tests.clear_authentication();
insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data)
  values (gen_random_uuid(), 'ada@test.local', '{"full_name":"Ada Lovelace","avatar_url":"https://x.test/a.png"}', '{}');
select is((select display_name from profiles p join auth.users u on u.id = p.id where u.email = 'ada@test.local'), 'Ada Lovelace', 'display_name falls back to full_name');
select is((select avatar_url from profiles p join auth.users u on u.id = p.id where u.email = 'ada@test.local'), 'https://x.test/a.png', 'avatar_url copied from metadata');
insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data)
  values (gen_random_uuid(), null, '{}', '{}');
select is((select count(*) from profiles where display_name = 'User'), 1::bigint, 'no email and no metadata falls back to User');
insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data)
  values (gen_random_uuid(), 'long@test.local', jsonb_build_object('display_name', repeat('n', 200), 'avatar_url', repeat('u', 900)), '{}');
select is((select length(display_name) || '/' || length(avatar_url) from profiles p join auth.users u on u.id = p.id where u.email = 'long@test.local'), '80/500', 'oversized metadata is truncated, signup still succeeds');

select * from finish();
rollback;
