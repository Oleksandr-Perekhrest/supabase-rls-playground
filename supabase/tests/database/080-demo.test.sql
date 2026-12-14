begin;
select plan(25);

-- The local seed already created demo users and teams; clear them inside this rolled-back transaction.
delete from teams;
delete from auth.users where raw_app_meta_data ? 'demo_key';

select tests.create_user('alice', 'demo');
select tests.create_user('bob', 'demo');
select tests.create_user('victor', 'demo');
select tests.create_user('eve', 'demo');
select tests.create_user('dan', 'ghost');
select tests.create_user('olena', 'ghost');
select tests.create_user('carol');
select private.seed_demo_data();

select ok((select is_demo from teams where name = 'Acme Demo Team'), 'Acme Demo Team is a demo team');
select is((select count(*) from team_members where team_id = tests.id_of('teams', 'Acme Demo Team')), 5::bigint, 'Acme has 5 members');
select is((select count(*) from columns where board_id = tests.id_of('boards', 'Product Launch')), 3::bigint, 'Product Launch has 3 columns');
select ok((select count(*) from cards where board_id = tests.id_of('boards', 'Product Launch')) >= 6, 'Product Launch has at least 6 cards');
select ok((select is_demo from teams where name = 'Eve''s Side Project'), 'Eve team is a demo team');

select set_config('t.team', tests.id_of('teams', 'Acme Demo Team')::text, true);
select set_config('t.bob', tests.get_user_id('bob')::text, true);

-- guard
select tests.authenticate_as('alice');
select throws_ok($$ delete from teams where name = 'Acme Demo Team' $$, 'P0001', 'demo_guard: the team is locked in the shared demo', 'cannot delete demo team');
select throws_ok($$ delete from boards where name = 'Product Launch' $$, 'P0001', 'demo_guard: boards is locked in the shared demo', 'cannot delete demo board');
select throws_ok(
  $$ update team_members set role = 'viewer' where user_id = current_setting('t.bob')::uuid $$,
  'P0001', 'demo_guard: membership is locked in the shared demo', 'cannot demote bob');
select throws_ok(
  $$ insert into team_invites (team_id, role) values (current_setting('t.team')::uuid, 'member') $$,
  'P0001', 'demo_guard: invites is locked in the shared demo', 'cannot invite');
select tests.authenticate_as('victor');
select throws_ok(
  $$ delete from team_members where user_id = auth.uid() $$,
  'P0001', 'demo_guard: membership is locked in the shared demo', 'victor cannot leave');

-- moving a membership row out of the demo team is blocked (column privilege)
select tests.clear_authentication();
select set_config('t.carolteam', (select id::text from (select gen_random_uuid() as id) x), true);
insert into teams (id, name, created_by) values (current_setting('t.carolteam')::uuid, 'Carol Home', tests.get_user_id('carol'));
insert into team_members (team_id, user_id, role) values (current_setting('t.carolteam')::uuid, tests.get_user_id('alice'), 'owner');
select tests.authenticate_as('alice');
select throws_ok(
  $$ update team_members set team_id = current_setting('t.carolteam')::uuid where team_id = current_setting('t.team')::uuid and user_id = current_setting('t.bob')::uuid $$,
  '42501', null, 'alice cannot move bob out of the demo team');

-- content stays free
select tests.authenticate_as('bob');
select lives_ok($$ update cards set title = 'Edited by bob' where title = 'Write launch announcement' $$, 'bob updates a card');
select lives_ok(
  $$ update cards set column_id = (select id from columns where name = 'Done' and board_id = cards.board_id) where title = 'Edited by bob' $$,
  'bob moves a card');
select tests.authenticate_as('alice');
with d as (delete from cards where title = 'Register product domain' returning 1)
select is((select count(*) from d), 1::bigint, 'alice deletes a card');

-- new teams
select lives_ok($$ insert into teams (name) values ('Alice Scratch') $$, 'alice creates a team');
select ok((select is_demo from teams where name = 'Alice Scratch'), 'alice team is demo');
select tests.authenticate_as('carol');
select lives_ok($$ insert into teams (name) values ('Carol Team') $$, 'carol creates a team');
select ok(not (select is_demo from teams where name = 'Carol Team'), 'carol team is not demo');
with d as (delete from teams where name = 'Carol Team' returning 1)
select is((select count(*) from d), 1::bigint, 'carol deletes her team');
select lives_ok($$ insert into teams (name) values ('Carol Keep') $$, 'carol creates another team');

-- reset
select tests.clear_authentication();
select lives_ok($$ select private.reset_demo_data() $$, 'reset_demo_data runs');
select is((select count(*) from teams where name = 'Alice Scratch'), 0::bigint, 'Alice Scratch is gone');
select is((select count(*) from teams where name = 'Carol Keep'), 1::bigint, 'carol team survives reset');
select ok((select count(*) from cards where board_id = tests.id_of('boards', 'Product Launch')) >= 6, 'Acme cards re-seeded');

select tests.authenticate_as('alice');
select throws_ok($$ select private.reset_demo_data() $$, '42501', null, 'end user cannot call reset_demo_data');

select * from finish();
rollback;
