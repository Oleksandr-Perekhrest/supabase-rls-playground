begin;
select plan(36);

select tests.make_acme();

-- ids are looked up as postgres (RLS bypassed) and stored for later use
select set_config('t.acme', tests.id_of('teams', 'Acme')::text, true);
select set_config('t.board', tests.id_of('boards', 'Acme Board')::text, true);
select set_config('t.col', tests.id_of('columns', 'Todo')::text, true);
select set_config('t.card', tests.id_of('cards', 'Acme card')::text, true);
select set_config('t.eveteam', tests.id_of('teams', 'Eve Team')::text, true);

-- visibility
select tests.authenticate_as('victor');
select is((select count(*) from cards where title = 'Acme card'), 1::bigint, 'viewer sees the card');
select tests.authenticate_as('eve');
select is((select count(*) from cards where title = 'Acme card'), 0::bigint, 'outsider does not see the card');
select is((select count(*) from boards where name = 'Acme Board'), 0::bigint, 'outsider does not see the board');

-- viewer cannot write
select tests.authenticate_as('victor');
with u as (update cards set title = 'x' returning 1)
select is((select count(*) from u), 0::bigint, 'viewer update affects 0 rows');
select throws_ok(
  format($$ insert into cards (board_id, column_id, title, position) values (%L, %L, 'v', 1) $$,
    current_setting('t.board'), current_setting('t.col')),
  '42501', null, 'viewer cannot insert a card');

-- member update / delete
select tests.authenticate_as('bob');
with u as (update cards set title = 'Renamed' where id = current_setting('t.card')::uuid returning 1)
select is((select count(*) from u), 1::bigint, 'member updates a card title');

select lives_ok(
  format($$ insert into cards (board_id, column_id, title, position) values (%L, %L, 'bob card', 2) $$,
    current_setting('t.board'), current_setting('t.col')),
  'member creates a card');
with d as (delete from cards where title = 'bob card' returning 1)
select is((select count(*) from d), 1::bigint, 'member deletes own card');
with d as (delete from cards where id = current_setting('t.card')::uuid returning 1)
select is((select count(*) from d), 0::bigint, 'member cannot delete a card created by alice');

select tests.authenticate_as('alice');
select lives_ok(
  format($$ insert into cards (board_id, column_id, title, position) values (%L, %L, 'bob card 2', 3) $$,
    current_setting('t.board'), current_setting('t.col')),
  'alice creates a card');
with d as (delete from cards where title = 'bob card 2' returning 1)
select is((select count(*) from d), 1::bigint, 'owner deletes any card');

-- Review Focus #1: cross-tenant moves
select tests.clear_authentication();
insert into teams (name, created_by) values ('Bob Team', tests.get_user_id('bob'));
select set_config('t.bobteam', tests.id_of('teams', 'Bob Team')::text, true);
insert into boards (team_id, name) values (current_setting('t.bobteam')::uuid, 'Bob Board');
insert into columns (board_id, name, position) values (tests.id_of('boards', 'Bob Board'), 'Bob col', 1);

select tests.authenticate_as('bob');
select throws_ok(
  format($$ update cards set column_id = %L where id = %L $$, tests.id_of('columns', 'Bob col'), current_setting('t.card')),
  '42501', null, 'cannot move a card to a column of another board');
select throws_ok(
  format($$ update cards set board_id = %L where id = %L $$, tests.id_of('boards', 'Bob Board'), current_setting('t.card')),
  '42501', null, 'board_id is immutable');
select tests.authenticate_as('eve');
select throws_ok(
  format($$ insert into cards (board_id, column_id, title, position) values (%L, %L, 'e', 1) $$,
    current_setting('t.board'), current_setting('t.col')),
  '42501', null, 'outsider cannot insert into a foreign board');

-- Review Focus #2: assignee must be on the team
select tests.authenticate_as('bob');
select throws_ok(
  format($$ update cards set assignee_id = %L where id = %L $$, tests.get_user_id('eve'), current_setting('t.card')),
  '42501', null, 'cannot assign a stranger');
with u as (update cards set assignee_id = tests.get_user_id('victor') where id = current_setting('t.card')::uuid returning 1)
select is((select count(*) from u), 1::bigint, 'can assign a team member');

-- visibility guard
select throws_like(
  format($$ update boards set is_public = true where id = %L $$, current_setting('t.board')),
  'board_visibility:%', 'member cannot publish a board');
select throws_ok(
  format($$ update boards set is_public = true where id = %L $$, current_setting('t.board')),
  '42501', null, 'visibility guard uses 42501');
select tests.authenticate_as('alice');
select lives_ok(
  format($$ update boards set is_public = true where id = %L $$, current_setting('t.board')),
  'owner can publish a board');

-- immutable team_id
select tests.authenticate_as('bob');
select throws_ok(
  format($$ update boards set team_id = %L where id = %L $$, current_setting('t.eveteam'), current_setting('t.board')),
  '42501', null, 'board team_id is immutable');

-- anon can read the now-public board but not write
select tests.authenticate_as_anon();
select is((select count(*) from cards where title <> '' and board_id = current_setting('t.board')::uuid), 1::bigint, 'anon reads cards of a public board');

-- columns CRUD per role (board is public now, so anon is exercised in 050)
select tests.authenticate_as('bob');
select lives_ok(
  format($$ insert into columns (board_id, name, position) values (%L, 'Bob col 2', 5) $$, current_setting('t.board')),
  'member inserts a column');
with u as (update columns set name = 'Renamed col' where name = 'Bob col 2' returning 1)
select is((select count(*) from u), 1::bigint, 'member renames a column');
select throws_ok(
  format($$ update columns set board_id = %L where id = %L $$, tests.id_of('boards', 'Bob Board'), current_setting('t.col')),
  '42501', null, 'column board_id is immutable');
with d as (delete from columns where name = 'Renamed col' returning 1)
select is((select count(*) from d), 0::bigint, 'member cannot delete a column');
select tests.authenticate_as('victor');
select throws_ok(
  format($$ insert into columns (board_id, name, position) values (%L, 'v', 6) $$, current_setting('t.board')),
  '42501', null, 'viewer cannot insert a column');
with u as (update columns set name = 'v' where name = 'Renamed col' returning 1)
select is((select count(*) from u), 0::bigint, 'viewer cannot update a column');
select tests.authenticate_as('eve');
select throws_ok(
  format($$ insert into columns (board_id, name, position) values (%L, 'e', 7) $$, current_setting('t.board')),
  '42501', null, 'outsider cannot insert a column');
select tests.authenticate_as('alice');
with d as (delete from columns where name = 'Renamed col' returning 1)
select is((select count(*) from d), 1::bigint, 'owner deletes a column');

-- cards.created_by cannot be spoofed
select tests.authenticate_as('bob');
select throws_ok(
  format($$ insert into cards (board_id, column_id, title, position, created_by) values (%L, %L, 'spoof', 1, %L) $$,
    current_setting('t.board'), current_setting('t.col'), tests.get_user_id('alice')),
  '42501', null, 'cannot spoof created_by on insert');

-- payload caps
select throws_ok(
  format($$ insert into boards (team_id, name) values (%L, repeat('a', 81)) $$, current_setting('t.acme')),
  '23514', null, 'overlong board name rejected');
select throws_ok(
  format($$ insert into boards (team_id, name) values (%L, '') $$, current_setting('t.acme')),
  '23514', null, 'empty board name rejected');
select throws_ok(
  format($$ insert into columns (board_id, name, position) values (%L, repeat('a', 81), 9) $$, current_setting('t.board')),
  '23514', null, 'overlong column name rejected');
select throws_ok(
  format($$ insert into columns (board_id, name, position) values (%L, '', 9) $$, current_setting('t.board')),
  '23514', null, 'empty column name rejected');
select throws_ok(
  format($$ update cards set description = repeat('a', 5001) where id = %L $$, current_setting('t.card')),
  '23514', null, 'overlong card description rejected');
select lives_ok(
  format($$ update cards set description = repeat('a', 5000) where id = %L $$, current_setting('t.card')),
  'description at the cap is accepted');

select * from finish();
rollback;
