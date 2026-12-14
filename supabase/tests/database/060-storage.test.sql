begin;
select plan(17);

select tests.make_acme();
select set_config('t.team', tests.id_of('teams', 'Acme')::text, true);
select set_config('t.card', tests.id_of('cards', 'Acme card')::text, true);

-- Eve's team has no board yet: give it a card so we can test cross-team card paths.
do $$
declare
  v_team uuid := tests.id_of('teams', 'Eve Team');
  v_eve uuid := tests.get_user_id('eve');
  v_board uuid;
  v_col uuid;
  v_card uuid;
begin
  insert into public.boards (team_id, name) values (v_team, 'Eve Board') returning id into v_board;
  insert into public.columns (board_id, name, position) values (v_board, 'Todo', 1) returning id into v_col;
  insert into public.cards (board_id, column_id, title, position, created_by)
    values (v_board, v_col, 'Eve card', 1, v_eve) returning id into v_card;
  perform set_config('t.eve_card', v_card::text, true);
end $$;

select is(
  (select count(*) from storage.buckets
    where id = 'card-attachments' and name = 'card-attachments' and not public
      and file_size_limit = 1048576
      and allowed_mime_types = array['image/png','image/jpeg','image/gif','image/webp','application/pdf','text/plain']),
  1::bigint, 'bucket configured per spec');

-- member uploads
select tests.authenticate_as('bob');
select lives_ok(
  format($$ insert into storage.objects (bucket_id, name, owner_id) values ('card-attachments', %L, %L) $$,
    current_setting('t.team') || '/' || current_setting('t.card') || '/a.png', tests.get_user_id('bob')::text),
  'member can upload to own team card');

-- malformed paths: clean RLS denial, not a cast error
select throws_ok(
  format($$ insert into storage.objects (bucket_id, name, owner_id) values ('card-attachments', 'not-a-uuid/x/a.png', %L) $$, tests.get_user_id('bob')::text),
  '42501', null, 'non-uuid path is an RLS denial');
select throws_ok(
  format($$ insert into storage.objects (bucket_id, name, owner_id) values ('card-attachments', %L, %L) $$,
    current_setting('t.team') || '/a.png', tests.get_user_id('bob')::text),
  '42501', null, 'path with missing card segment is denied');
select throws_ok(
  format($$ insert into storage.objects (bucket_id, name, owner_id) values ('card-attachments', %L, %L) $$,
    current_setting('t.team') || '/' || current_setting('t.eve_card') || '/a.png', tests.get_user_id('bob')::text),
  '42501', null, 'card from another team is denied');
select throws_ok(
  format($$ insert into storage.objects (bucket_id, name, owner_id) values ('card-attachments', %L, %L) $$,
    current_setting('t.team') || '/' || 'not-a-uuid' || '/a.png', tests.get_user_id('bob')::text),
  '42501', null, 'non-uuid card segment is denied');

select throws_ok(
  format($$ insert into storage.objects (bucket_id, name, owner_id) values ('card-attachments', %L, %L) $$,
    upper(current_setting('t.team')) || '/' || current_setting('t.card') || '/a.png', tests.get_user_id('bob')::text),
  '42501', null, 'uppercase team uuid is denied');
select throws_ok(
  format($$ insert into storage.objects (bucket_id, name, owner_id) values ('card-attachments', %L, %L) $$,
    current_setting('t.team') || '/' || current_setting('t.card') || '/x/a.png', tests.get_user_id('bob')::text),
  '42501', null, 'deeper path is denied');
select throws_ok(
  format($$ insert into storage.objects (bucket_id, name, owner_id) values ('card-attachments', %L, %L) $$,
    '{' || current_setting('t.team') || '}/' || current_setting('t.card') || '/a.png', tests.get_user_id('bob')::text),
  '42501', null, 'brace-wrapped uuid is denied');

-- viewer
select tests.authenticate_as('victor');
select throws_ok(
  format($$ insert into storage.objects (bucket_id, name, owner_id) values ('card-attachments', %L, %L) $$,
    current_setting('t.team') || '/' || current_setting('t.card') || '/v.png', tests.get_user_id('victor')::text),
  '42501', null, 'viewer cannot upload');
select is((select count(*) from storage.objects where bucket_id = 'card-attachments'), 1::bigint, 'viewer can read team objects');

-- outsider
select tests.authenticate_as('eve');
select throws_ok(
  format($$ insert into storage.objects (bucket_id, name, owner_id) values ('card-attachments', %L, %L) $$,
    current_setting('t.team') || '/' || current_setting('t.card') || '/e.png', tests.get_user_id('eve')::text),
  '42501', null, 'outsider cannot upload');
select is((select count(*) from storage.objects where bucket_id = 'card-attachments'), 0::bigint, 'outsider sees no objects');

-- Direct deletes are blocked by storage.protect_delete unless this setting is on.
select set_config('storage.allow_delete_query', 'true', true);

-- viewer cannot delete someone else's object
select tests.authenticate_as('victor');
with d as (delete from storage.objects where bucket_id = 'card-attachments' returning 1)
select is((select count(*) from d), 0::bigint, 'viewer cannot delete another user''s object');

-- outsider cannot delete
select tests.authenticate_as('eve');
with d as (delete from storage.objects where bucket_id = 'card-attachments' returning 1)
select is((select count(*) from d), 0::bigint, 'outsider cannot delete');

select tests.authenticate_as('bob');
with d as (delete from storage.objects where bucket_id = 'card-attachments' returning 1)
select is((select count(*) from d), 1::bigint, 'uploader deletes own object');

-- owner deletes someone else's object
select tests.authenticate_as('bob');
insert into storage.objects (bucket_id, name, owner_id)
values ('card-attachments', current_setting('t.team') || '/' || current_setting('t.card') || '/b.png', tests.get_user_id('bob')::text);
select tests.authenticate_as('alice');
with d as (delete from storage.objects where bucket_id = 'card-attachments' returning 1)
select is((select count(*) from d), 1::bigint, 'team owner deletes another user''s object');

select * from finish();
rollback;
