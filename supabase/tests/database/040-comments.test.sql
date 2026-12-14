begin;
select plan(8);

select tests.make_acme();
select set_config('t.card', tests.id_of('cards', 'Acme card')::text, true);

-- bob (member) can comment
select tests.authenticate_as('bob');
select lives_ok(
  format($$ insert into card_comments (card_id, body) values (%L, 'bob says hi') $$, current_setting('t.card')),
  'member can comment');

-- viewer cannot comment
select tests.authenticate_as('victor');
select throws_ok(
  format($$ insert into card_comments (card_id, body) values (%L, 'v') $$, current_setting('t.card')),
  '42501', null, 'viewer cannot comment');
select is((select count(*) from card_comments where card_id = current_setting('t.card')::uuid), 1::bigint, 'viewer can read comments');

-- outsider sees nothing
select tests.authenticate_as('eve');
select is((select count(*) from card_comments where card_id = current_setting('t.card')::uuid), 0::bigint, 'outsider cannot read comments');

-- author edits own comment; another owner cannot edit it
select tests.authenticate_as('bob');
with u as (update card_comments set body = 'edited' returning 1)
select is((select count(*) from u), 1::bigint, 'author edits own comment');

select tests.authenticate_as('alice');
with u as (update card_comments set body = 'hijacked' returning 1)
select is((select count(*) from u), 0::bigint, 'owner cannot edit another user''s comment');

-- owner can delete another user's comment
with d as (delete from card_comments returning 1)
select is((select count(*) from d), 1::bigint, 'owner deletes another user''s comment');

-- cannot impersonate another author
select tests.authenticate_as('bob');
select throws_ok(
  format($$ insert into card_comments (card_id, author_id, body) values (%L, %L, 'fake') $$,
    current_setting('t.card'), tests.get_user_id('alice')),
  '42501', null, 'cannot comment as someone else');

select * from finish();
rollback;
