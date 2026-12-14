begin;
select plan(20);

select tests.create_user('alice');
select tests.create_user('bob');
select tests.create_user('victor');
select tests.create_user('eve');

-- alice creates the team (no RETURNING: the owner row is added by an AFTER trigger)
select tests.authenticate_as('alice');
select lives_ok($$ insert into teams (name) values ('Acme') $$, 'alice can create a team');
select set_config('test.acme', (select id::text from teams where name = 'Acme'), true);
select is(
  (select role::text from team_members where team_id = current_setting('test.acme')::uuid and user_id = (select auth.uid())),
  'owner', 'creator becomes owner');

select throws_ok(
  format($$ insert into teams (name, created_by) values ('Fake', %L) $$, tests.get_user_id('bob')),
  '42501', null, 'cannot create a team on behalf of someone else');

-- eve is an outsider
select tests.authenticate_as('eve');
select is((select count(*) from teams where name = 'Acme'), 0::bigint, 'outsider cannot see the team');
select is((select count(*) from team_members where team_id = current_setting('test.acme')::uuid), 0::bigint, 'outsider cannot see members');

-- alice adds members
select tests.authenticate_as('alice');
select lives_ok(
  format($$ insert into team_members (team_id, user_id, role) values (%L, %L, 'member') $$, current_setting('test.acme'), tests.get_user_id('bob')),
  'owner adds a member');
select lives_ok(
  format($$ insert into team_members (team_id, user_id, role) values (%L, %L, 'viewer') $$, current_setting('test.acme'), tests.get_user_id('victor')),
  'owner adds a viewer');

-- bob (member) cannot manage
select tests.authenticate_as('bob');
select throws_ok(
  format($$ insert into team_members (team_id, user_id, role) values (%L, %L, 'member') $$, current_setting('test.acme'), tests.get_user_id('eve')),
  '42501', null, 'member cannot add members');
with u as (update teams set name = 'X' where id = current_setting('test.acme')::uuid returning 1)
select is((select count(*) from u), 0::bigint, 'member cannot rename the team');
with u as (update team_members set role = 'owner' where team_id = current_setting('test.acme')::uuid and user_id = (select auth.uid()) returning 1)
select is((select count(*) from u), 0::bigint, 'member cannot promote self to owner');

-- invites
select is((select count(*) from team_invites), 0::bigint, 'member sees no invites');
select tests.authenticate_as('alice');
select lives_ok(
  format($$ insert into team_invites (team_id, role) values (%L, 'member') $$, current_setting('test.acme')),
  'owner creates a member invite');
select throws_ok(
  format($$ insert into team_invites (team_id, role) values (%L, 'owner') $$, current_setting('test.acme')),
  '23514', null, 'owner invites are rejected by check constraint');

-- victor leaves
select tests.authenticate_as('victor');
select lives_ok(
  format($$ delete from team_members where team_id = %L and user_id = (select auth.uid()) $$, current_setting('test.acme')),
  'a member can leave');
select is((select count(*) from teams where name = 'Acme'), 0::bigint, 'ex-member no longer sees the team');

-- last owner guard
select tests.authenticate_as('alice');
select throws_ok(
  format($$ delete from team_members where team_id = %L and user_id = (select auth.uid()) $$, current_setting('test.acme')),
  'P0001', 'last_owner: a team must keep at least one owner', 'last owner cannot leave');
select throws_ok(
  format($$ update team_members set role = 'member' where team_id = %L and user_id = (select auth.uid()) $$, current_setting('test.acme')),
  'P0001', 'last_owner: a team must keep at least one owner', 'last owner cannot demote self');

-- cascade delete of the whole team still works
select lives_ok(format($$ delete from teams where id = %L $$, current_setting('test.acme')), 'owner can delete the team (cascade passes the guard)');
select tests.clear_authentication();
select is((select count(*) from team_members where team_id = current_setting('test.acme')::uuid), 0::bigint, 'memberships cascaded away');

-- membership rows can only change role
select tests.authenticate_as('alice');
select throws_ok(
  format($$ update team_members set team_id = %L where user_id = %L $$, current_setting('test.acme'), tests.get_user_id('bob')),
  '42501', null, 'owner cannot update team_members.team_id');

select * from finish();
rollback;
