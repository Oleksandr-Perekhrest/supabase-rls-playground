begin;
select plan(8);
select tests.create_user('carol');
select is((select kind::text from profiles where id = tests.get_user_id('carol')), 'regular', 'new user gets regular profile');
-- user_metadata cannot elevate kind
insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data)
  values (gen_random_uuid(), 'sneaky@test.local', '{"kind":"demo"}', '{}');
select is((select kind::text from profiles p join auth.users u on u.id = p.id where u.email = 'sneaky@test.local'), 'regular', 'user_metadata kind is ignored');
select tests.create_user('dan', 'ghost');
select is((select demo_key from profiles where id = tests.get_user_id('dan')), 'dan', 'app_metadata demo_key is stored');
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

select * from finish();
rollback;
