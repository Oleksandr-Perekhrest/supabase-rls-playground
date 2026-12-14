begin;
select plan(17);

select tests.make_acme();
select set_config('t.board', tests.id_of('boards', 'Acme Board')::text, true);
select set_config('t.card', tests.id_of('cards', 'Acme card')::text, true);
select set_config('t.col2', gen_random_uuid()::text, true);
insert into columns (id, board_id, name, position)
values (current_setting('t.col2')::uuid, current_setting('t.board')::uuid, 'Doing', 2);
truncate activity_log;

-- bob edits a card title
select tests.authenticate_as('bob');
update cards set title = 'Renamed' where id = current_setting('t.card')::uuid;
select is((select count(*) from activity_log where action = 'cards.update'), 1::bigint, 'title update logged once');
select is((select actor_id from activity_log where action = 'cards.update'), tests.get_user_id('bob'), 'actor is bob');
select ok((select succeeded from activity_log where action = 'cards.update'), 'logged as succeeded');

-- bob moves it
update cards set column_id = current_setting('t.col2')::uuid where id = current_setting('t.card')::uuid;
select is((select count(*) from activity_log where action = 'cards.move'), 1::bigint, 'column change logged as cards.move');

-- tamper-proof
select tests.authenticate_as('victor');
select throws_ok(
  format($$ insert into activity_log (team_id, action, succeeded) values (%L, 'x', true) $$, tests.id_of('teams', 'Acme')),
  '42501', null, 'cannot insert into activity_log');
select tests.authenticate_as('bob');
with u as (update activity_log set action = 'forged' returning 1)
select is((select count(*) from u), 0::bigint, 'cannot update activity_log');

-- denied attempts
select tests.authenticate_as('victor');
select lives_ok(
  format($$ select log_denied_attempt(%L, 'cards.move', '{}') $$, current_setting('t.board')),
  'member can log a denied attempt');
select is((select count(*) from activity_log where actor_id = tests.get_user_id('victor') and not succeeded), 1::bigint, 'denied row recorded for victor');
select ok(
  (select count(*) from activity_log where team_id = tests.id_of('teams', 'Acme')) >= 1,
  'member can read Acme activity');
select throws_ok(
  format($$ select log_denied_attempt(%L, repeat('a', 65), '{}') $$, current_setting('t.board')),
  '22001', null, 'overlong action rejected');

select throws_ok(
  format($$ select log_denied_attempt(%L, 'cards.move', jsonb_build_object('k', repeat('a', 3000))) $$, current_setting('t.board')),
  '22001', null, 'oversized details rejected');
select throws_ok(
  format($$ select log_denied_attempt(%L, 'cards.move', '"just a string"') $$, current_setting('t.board')),
  '22023', null, 'non-object details rejected');
select lives_ok(
  format($$ select log_denied_attempt(%L, 'cards.move', null) $$, current_setting('t.board')),
  'null details treated as empty object');

select tests.authenticate_as('eve');
select throws_ok(
  format($$ select log_denied_attempt(%L, 'cards.move', '{}') $$, current_setting('t.board')),
  '42501', null, 'outsider cannot log a denied attempt');
select is((select count(*) from activity_log), 0::bigint, 'outsider sees no Acme activity');

-- board delete with cards and comments does not break on FK from logging
select tests.authenticate_as('bob');
insert into card_comments (card_id, body) values (current_setting('t.card')::uuid, 'hello');
select tests.authenticate_as('alice');
select lives_ok(
  format($$ delete from boards where id = %L $$, current_setting('t.board')),
  'deleting a board with cards and comments works');

-- team delete cascade
select lives_ok(
  format($$ delete from teams where id = %L $$, tests.id_of('teams', 'Acme')),
  'deleting the team cascades without logging FK errors');

select * from finish();
rollback;
