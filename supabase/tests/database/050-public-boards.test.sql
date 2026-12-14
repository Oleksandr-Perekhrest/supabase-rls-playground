begin;
select plan(19);

select tests.make_acme();
select set_config('t.card', tests.id_of('cards', 'Acme card')::text, true);
select set_config('t.board', tests.id_of('boards', 'Acme Board')::text, true);
select set_config('t.col', tests.id_of('columns', 'Todo')::text, true);

-- fixtures (as postgres): bob is assignee, and comments on the card
update cards set assignee_id = tests.get_user_id('bob') where id = current_setting('t.card')::uuid;
insert into card_comments (card_id, author_id, body)
  values (current_setting('t.card')::uuid, tests.get_user_id('bob'), 'public comment');

-- private board: anon sees nothing
select tests.authenticate_as_anon();
select is((select count(*) from boards where id = current_setting('t.board')::uuid), 0::bigint, 'anon sees no boards while private');
select is((select count(*) from columns where board_id = current_setting('t.board')::uuid), 0::bigint, 'anon sees no columns while private');
select is((select count(*) from cards where board_id = current_setting('t.board')::uuid), 0::bigint, 'anon sees no cards while private');
select is((select count(*) from card_comments where card_id = current_setting('t.card')::uuid), 0::bigint, 'anon sees no comments while private');

-- the assignee profile is hidden while the board is private
select is((select count(*) from profiles where id = tests.get_user_id('bob')), 0::bigint, 'anon sees no assignee profile while private');

-- owner publishes
select tests.authenticate_as('alice');
with u as (update boards set is_public = true where id = current_setting('t.board')::uuid returning 1)
select is((select count(*) from u), 1::bigint, 'owner publishes the board');

-- public: anon can read
select tests.authenticate_as_anon();
select is((select count(*) from boards where id = current_setting('t.board')::uuid), 1::bigint, 'anon sees the public board');
select is((select count(*) from columns where board_id = current_setting('t.board')::uuid), 1::bigint, 'anon sees its column');
select is((select count(*) from cards where board_id = current_setting('t.board')::uuid), 1::bigint, 'anon sees its card');
select is((select count(*) from card_comments where card_id = current_setting('t.card')::uuid), 1::bigint, 'anon sees its comments');
select is((select count(*) from profiles where id = tests.get_user_id('bob')), 1::bigint, 'anon sees the assignee profile');
select is((select count(*) from profiles where id = tests.get_user_id('victor')), 0::bigint, 'anon does not see a profile unrelated to the board');

-- anon may read only display_name/avatar_url, never kind or demo_key
select is((select count(*) from (select id, display_name, avatar_url from profiles where id = tests.get_user_id('bob')) s), 1::bigint, 'anon can select public profile columns');
select throws_ok($$ select kind from profiles $$, '42501', null, 'anon cannot select profiles.kind');
select throws_ok($$ select demo_key from profiles $$, '42501', null, 'anon cannot select profiles.demo_key');

-- anon is read-only and sees no team data
select throws_ok(
  format($$ insert into cards (board_id, column_id, title, position) values (%L, %L, 'x', 9) $$,
    current_setting('t.board'), current_setting('t.col')),
  '42501', null, 'anon cannot insert a card');
-- anon has no UPDATE privilege at all (revoked in Task 4), so this is denied outright rather than matching 0 rows
select throws_ok($$ update cards set title = 'x' $$, '42501', null, 'anon cannot update cards');
select is((select count(*) from team_members), 0::bigint, 'anon sees no team members');
select is((select count(*) from activity_log), 0::bigint, 'anon sees no activity log');

select * from finish();
rollback;
