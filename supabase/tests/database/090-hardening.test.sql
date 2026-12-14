begin;
select plan(31);

-- F6: a function created by postgres in public is not callable by API roles by default
create function public.zz_probe() returns int language sql as 'select 1';
select ok(not has_function_privilege('anon', 'public.zz_probe()', 'execute'), 'anon cannot execute new public functions');
select ok(not has_function_privilege('authenticated', 'public.zz_probe()', 'execute'), 'authenticated cannot execute new public functions');

-- team_invites: only team_id and role are client-settable
select ok(has_column_privilege('authenticated', 'public.team_invites', 'team_id', 'insert'), 'team_id is insertable');
select ok(has_column_privilege('authenticated', 'public.team_invites', 'role', 'insert'), 'role is insertable');
select ok(not has_column_privilege('authenticated', 'public.team_invites', c, 'insert'), 'no insert on ' || c)
  from unnest(array['id','token','created_by','expires_at','used_at','used_by']) c;

-- behaviour: owner cannot choose the token, but can create a normal invite
select tests.make_acme();
select tests.authenticate_as('alice');
select throws_ok(
  $$ insert into public.team_invites (team_id, role, token) values (tests.id_of('teams','Acme'), 'member', 'chosen') $$,
  '42501', null, 'owner cannot choose the invite token');
select lives_ok(
  $$ insert into public.team_invites (team_id, role) values (tests.id_of('teams','Acme'), 'member') $$,
  'owner can create a normal invite');
select tests.clear_authentication();
select is((select length(token) from public.team_invites where team_id = tests.id_of('teams','Acme') and token <> 'chosen'), 48, 'server-generated token');

-- no API role holds TRUNCATE / REFERENCES / TRIGGER on any public table
select is_empty($$ select table_name, grantee, privilege_type from information_schema.table_privileges
  where table_schema = 'public' and grantee in ('anon','authenticated')
    and privilege_type in ('TRUNCATE','REFERENCES','TRIGGER') $$,
  'no TRUNCATE/REFERENCES/TRIGGER for API roles');

-- activity_log is read-only at the privilege level too; profiles rows come only from the signup trigger
select ok(not has_table_privilege('authenticated', 'public.activity_log', p), 'activity_log no ' || p)
  from unnest(array['insert','update','delete']) p;
select ok(not has_table_privilege(r, 'public.profiles', 'insert'), r || ' cannot insert profiles')
  from unnest(array['anon','authenticated']) r;
select ok(not has_column_privilege('anon', 'public.profiles', 'display_name', 'insert'), 'anon cannot insert profile columns');

select has_index('public', 'activity_log', 'activity_log_board_id_created_at_idx', 'feed index exists');

-- default privileges: a table created later by postgres gets no TRUNCATE/REFERENCES/TRIGGER for API roles
create table public.zz_probe_t (id int);
select ok(not has_table_privilege(r, 'public.zz_probe_t', p), r || ' no ' || p || ' on new tables')
  from unnest(array['anon','authenticated']) r, unnest(array['truncate','references','trigger']) p;

-- blocker fix: a member can create a board and read it back in the same statement
select tests.authenticate_as('bob');   -- bob is a member of Acme (tests.make_acme)
select lives_ok(
  $$ insert into public.boards (team_id, name) values (tests.id_of('teams','Acme'), 'Returning probe') returning id $$,
  'member can insert ... returning on boards');
-- visibility is unchanged: an outsider still sees only public boards, anon still sees public boards
select tests.authenticate_as('eve');
select is((select count(*)::int from public.boards where team_id = tests.id_of('teams','Acme') and not is_public), 0,
  'outsider sees no private Acme boards');
select tests.authenticate_as_anon();
select is((select count(*)::int from public.boards where not is_public), 0, 'anon sees no private boards');
select tests.clear_authentication();

-- storage: a former member can no longer delete their old uploads
select set_config('t.acme', tests.id_of('teams','Acme')::text, true);
insert into storage.objects (bucket_id, name, owner_id)
values ('card-attachments', current_setting('t.acme') || '/' || gen_random_uuid() || '/old.txt', tests.get_user_id('bob')::text);
delete from public.team_members where team_id = current_setting('t.acme')::uuid and user_id = tests.get_user_id('bob');
-- Direct deletes are blocked by storage.protect_delete unless this setting is on.
select set_config('storage.allow_delete_query', 'true', true);
select tests.authenticate_as('bob');
-- No WHERE and no RETURNING on purpose: RETURNING would also apply the select policy, which already hides the row.
delete from storage.objects;
select tests.clear_authentication();
select is(
  (select count(*)::int from storage.objects
    where bucket_id = 'card-attachments' and name like current_setting('t.acme') || '/%'),
  1, 'former member cannot delete their old upload');

select * from finish();
rollback;
