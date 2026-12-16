begin;
select plan(6);

-- demo users are seeded outside tests.create_user: set the claims directly
select set_config('request.jwt.claims', jsonb_build_object('sub', (select id from profiles where demo_key = 'alice'), 'role', 'authenticated')::text, true);
set local role authenticated;
select is(public.demo_home_board_id(), (select id from boards where name = 'Product Launch'), 'alice lands on Product Launch');
reset role;
select set_config('request.jwt.claims', jsonb_build_object('sub', (select id from profiles where demo_key = 'bob'), 'role', 'authenticated')::text, true);
set local role authenticated;
select is(public.demo_home_board_id(), (select id from boards where name = 'Product Launch'), 'bob lands on Product Launch');
reset role;
select set_config('request.jwt.claims', jsonb_build_object('sub', (select id from profiles where demo_key = 'victor'), 'role', 'authenticated')::text, true);
set local role authenticated;
select is(public.demo_home_board_id(), (select id from boards where name = 'Product Launch'), 'victor lands on Product Launch');
reset role;
select set_config('request.jwt.claims', jsonb_build_object('sub', (select id from profiles where demo_key = 'eve'), 'role', 'authenticated')::text, true);
set local role authenticated;
select is(public.demo_home_board_id(), (select id from boards where name = 'Ideas'), 'eve lands on Ideas');
reset role;

select tests.create_user('carol');
select tests.authenticate_as('carol');
select is(public.demo_home_board_id(), null::uuid, 'a regular user has no demo home board');
select tests.clear_authentication();

select ok(not has_function_privilege('anon', 'public.demo_home_board_id()', 'execute'), 'anon cannot execute demo_home_board_id');

select * from finish();
rollback;
