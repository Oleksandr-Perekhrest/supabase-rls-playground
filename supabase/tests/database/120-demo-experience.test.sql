begin;
select plan(17);

select has_trigger('auth', 'users', 'lock_demo_credentials'::name, 'demo credential lock exists');
select has_trigger('public', 'boards', 'boards_lock_demo_visibility'::name, 'demo visibility lock exists');
select ok(exists(select 1 from boards where name = 'Public Roadmap' and is_public), 'seeded Public Roadmap is public');
select ok(exists(select 1 from boards where name = 'Product Launch' and not is_public), 'Product Launch stays private');
select is((select count(*)::int from columns c join boards b on b.id = c.board_id where b.name = 'Public Roadmap'), 3, 'Public Roadmap has 3 columns');
select is(public.demo_public_board_id(), (select id from boards where name = 'Public Roadmap'), 'demo_public_board_id finds Public Roadmap');
select ok(has_function_privilege('anon', 'public.demo_public_board_id()', 'execute'), 'anon can execute demo_public_board_id');
select ok(has_function_privilege('authenticated', 'public.demo_public_board_id()', 'execute'), 'authenticated can execute demo_public_board_id');
-- postgres (cron/reset path) may still change demo credentials
select lives_ok($$ update auth.users set encrypted_password = extensions.crypt('x', extensions.gen_salt('bf'))
  where raw_app_meta_data->>'demo_key' = 'alice' $$, 'postgres can restore demo credentials');
-- anon sees the seeded public board through RLS
select tests.authenticate_as_anon();
select is((select count(*)::int from boards where name = 'Public Roadmap'), 1, 'anon sees Public Roadmap');
select tests.clear_authentication();
-- seeded (demo) users: tests.authenticate_as only knows @test.local users, so set the claims directly
select set_config('request.jwt.claims', jsonb_build_object('sub', (select id from profiles where demo_key = 'eve'), 'role', 'authenticated')::text, true);
set local role authenticated;
select is((select count(*)::int from boards where name = 'Product Launch'), 0, 'Eve does not see Product Launch');
reset role;
select set_config('request.jwt.claims', jsonb_build_object('sub', (select id from profiles where demo_key = 'alice'), 'role', 'authenticated')::text, true);
set local role authenticated;
select throws_ok($$ update boards set is_public = false where name = 'Public Roadmap' $$, 'P0001',
  'demo_guard: board visibility is locked in the shared demo', 'demo owner cannot unpublish the demo board');
-- count the updated rows: a plain lives_ok would also pass if RLS silently filtered the row
with u as (update boards set name = name where name = 'Public Roadmap' returning 1)
select is((select count(*)::int from u), 1, 'demo owner can still rename');
select throws_ok($$ insert into boards (team_id, name, is_public) select id, 'Sneaky', true from teams where name = 'Acme Demo Team' $$, 'P0001',
  'demo_guard: board visibility is locked in the shared demo', 'demo owner cannot insert a public board');
select lives_ok($$ insert into boards (team_id, name, is_public) select id, 'Quiet', false from teams where name = 'Acme Demo Team' $$,
  'demo owner can insert a private board');
reset role;
select set_config('request.jwt.claims', jsonb_build_object('sub', (select id from profiles where demo_key = 'bob'), 'role', 'authenticated')::text, true);
set local role authenticated;
select throws_ok($$ update boards set is_public = true where name = 'Product Launch' $$, '42501', null,
  'demo member hits board_visibility first');
reset role;
select set_config('request.jwt.claims', '', true);
update boards set is_public = false where name = 'Public Roadmap';  -- as postgres: the guard ignores a null auth.uid()
select is(public.demo_public_board_id(), null::uuid, 'null when no demo board is public');

select * from finish();
rollback;
