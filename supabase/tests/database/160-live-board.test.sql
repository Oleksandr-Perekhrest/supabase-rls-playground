begin;
select plan(27);

select tests.make_acme();
select tests.create_user('ghosty', 'ghost');
insert into public.team_members (team_id, user_id, role)
  values (tests.id_of('teams', 'Acme'), tests.get_user_id('ghosty'), 'member');
select set_config('t.board', tests.id_of('boards', 'Acme Board')::text, true);
select set_config('realtime.topic', 'board:' || current_setting('t.board'), true);

-- topic_board parsing
select is(private.topic_board('board:' || current_setting('t.board')), current_setting('t.board')::uuid, 'topic_board parses a board topic');
select is(private.topic_board('board:' || upper(current_setting('t.board'))), null, 'non-canonical uuid is rejected');
select is(private.topic_board('board:nope'), null, 'garbage is null, not an error');
select is(private.topic_board('team:' || current_setting('t.board')), null, 'other prefixes are null');

-- one probe row to read back under each role
insert into realtime.messages (topic, extension, payload, event, private)
  values (current_setting('realtime.topic'), 'broadcast', '{}', 'live', true);

-- send (insert) on a private board
select tests.authenticate_as('alice');
select lives_ok(
  format($$ insert into realtime.messages (topic, extension, payload, event, private) values (%L, 'broadcast', '{}', 'live', true) $$, current_setting('realtime.topic')),
  'owner can send');
select tests.authenticate_as('bob');
select lives_ok(
  format($$ insert into realtime.messages (topic, extension, payload, event, private) values (%L, 'broadcast', '{}', 'live', true) $$, current_setting('realtime.topic')),
  'member can send');
select tests.authenticate_as('victor');
select lives_ok(
  format($$ insert into realtime.messages (topic, extension, payload, event, private) values (%L, 'broadcast', '{}', 'live', true) $$, current_setting('realtime.topic')),
  'viewer can send');
select lives_ok(
  format($$ insert into realtime.messages (topic, extension, payload, event, private) values (%L, 'presence', '{}', 'live', true) $$, current_setting('realtime.topic')),
  'viewer can send presence');
select tests.authenticate_as('bob');
select throws_ok(
  format($$ insert into realtime.messages (topic, extension, payload, event, private) values (%L, 'postgres_changes', '{}', 'live', true) $$, current_setting('realtime.topic')),
  '42501', null, 'other extensions cannot be inserted by clients');
select tests.authenticate_as('eve');
select throws_ok(
  format($$ insert into realtime.messages (topic, extension, payload, event, private) values (%L, 'broadcast', '{}', 'live', true) $$, current_setting('realtime.topic')),
  '42501', null, 'outsider cannot send on a private board');
select tests.authenticate_as_anon();
select throws_ok(
  format($$ insert into realtime.messages (topic, extension, payload, event, private) values (%L, 'broadcast', '{}', 'live', true) $$, current_setting('realtime.topic')),
  '42501', null, 'anon cannot send on a private board');

-- receive (select) on a private board; only the postgres probe row is counted by topic+event filter
select tests.authenticate_as('bob');
select cmp_ok((select count(*) from realtime.messages where topic = current_setting('realtime.topic')), '>=', 1::bigint, 'member can receive');
select tests.authenticate_as('victor');
select cmp_ok((select count(*) from realtime.messages where topic = current_setting('realtime.topic')), '>=', 1::bigint, 'viewer can receive');
select tests.authenticate_as('eve');
select is((select count(*) from realtime.messages where topic = current_setting('realtime.topic')), 0::bigint, 'outsider receives nothing');
select tests.authenticate_as_anon();
select is((select count(*) from realtime.messages where topic = current_setting('realtime.topic')), 0::bigint, 'anon receives nothing on a private board');

-- ghost roster on a private board
select tests.authenticate_as('bob');
select is((select array_agg(display_name) from public.board_ghosts(current_setting('t.board')::uuid)), array['ghosty'], 'member sees the ghost roster');
select tests.authenticate_as('eve');
select is((select count(*) from public.board_ghosts(current_setting('t.board')::uuid)), 0::bigint, 'outsider gets an empty roster');
select tests.authenticate_as_anon();
select is((select count(*) from public.board_ghosts(current_setting('t.board')::uuid)), 0::bigint, 'anon gets an empty roster on a private board');

-- publish the board
select tests.authenticate_as('alice');
update public.boards set is_public = true where id = current_setting('t.board')::uuid;

select tests.authenticate_as_anon();
select cmp_ok((select count(*) from realtime.messages where topic = current_setting('realtime.topic')), '>=', 1::bigint, 'anon can receive on a public board');
select throws_ok(
  format($$ insert into realtime.messages (topic, extension, payload, event, private) values (%L, 'broadcast', '{}', 'live', true) $$, current_setting('realtime.topic')),
  '42501', null, 'anon still cannot send on a public board');
select is((select array_agg(display_name) from public.board_ghosts(current_setting('t.board')::uuid)), array['ghosty'], 'anon sees the ghost roster on a public board');

-- a signed-in outsider may listen on a public board, but only team members may send or track
select tests.authenticate_as('eve');
select cmp_ok((select count(*) from realtime.messages where topic = current_setting('realtime.topic')), '>=', 1::bigint, 'signed-in outsider can receive on a public board');
select throws_ok(
  format($$ insert into realtime.messages (topic, extension, payload, event, private) values (%L, 'broadcast', '{}', 'live', true) $$, current_setting('realtime.topic')),
  '42501', null, 'signed-in outsider cannot send on a public board');
select throws_ok(
  format($$ insert into realtime.messages (topic, extension, payload, event, private) values (%L, 'presence', '{}', 'live', true) $$, current_setting('realtime.topic')),
  '42501', null, 'signed-in outsider cannot track presence on a public board');
select tests.authenticate_as('victor');
select lives_ok(
  format($$ insert into realtime.messages (topic, extension, payload, event, private) values (%L, 'broadcast', '{}', 'live', true) $$, current_setting('realtime.topic')),
  'a viewer of the team can still send on its public board');

-- policies are documented
select tests.clear_authentication();
select is((select count(*) from pg_policy p join pg_description d on d.objoid = p.oid
            where p.polrelid = 'realtime.messages'::regclass and p.polname in ('board_live_receive', 'board_live_send')), 2::bigint, 'both live policies carry a comment');
select is(private.topic_board(null), null, 'null topic is null');

select * from finish();
rollback;
