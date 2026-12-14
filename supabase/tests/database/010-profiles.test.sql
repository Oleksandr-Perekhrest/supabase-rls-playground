begin;
select plan(5);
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
select * from finish();
rollback;
