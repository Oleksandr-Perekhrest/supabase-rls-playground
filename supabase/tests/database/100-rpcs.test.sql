begin;
select plan(18);

select tests.make_acme();
select tests.create_user('zoe');
select tests.create_user('dina', 'demo');
select tests.create_user('nina');
select tests.create_user('oscar');

-- create_team
select tests.authenticate_as('zoe');
select isnt(public.create_team('Zoe Team'), null, 'create_team returns the id');
select is((select count(*)::int from public.teams where name = 'Zoe Team'), 1, 'creator sees the new team');
select is((select role::text from public.team_members tm join public.teams t on t.id = tm.team_id
           where t.name = 'Zoe Team' and tm.user_id = tests.get_user_id('zoe')), 'owner', 'creator is the owner');
select throws_ok($$ select public.create_team('') $$, '23514', null, 'empty team name is rejected');
select tests.authenticate_as('dina');
select public.create_team('Dina Team');
select tests.clear_authentication();
select is((select is_demo from public.teams where name = 'Dina Team'), true, 'demo users create demo teams');
select is((select is_demo from public.teams where name = 'Zoe Team'), false, 'regular users create regular teams');
select tests.authenticate_as_anon();
select throws_ok($$ select public.create_team('x') $$, '42501', null, 'anon cannot create teams');

-- accept_invite is service-role only
select tests.clear_authentication();
insert into public.team_invites (team_id, role, created_by, token)
  values (tests.id_of('teams','Acme'), 'member', tests.get_user_id('alice'), 'tok-ok'),
         (tests.id_of('teams','Acme'), 'viewer', tests.get_user_id('alice'), 'tok-bob'),
         (tests.id_of('teams','Acme'), 'member', tests.get_user_id('alice'), 'tok-old');
update public.team_invites set expires_at = now() - interval '1 minute' where token = 'tok-old';
select tests.authenticate_as('nina');
select throws_ok($$ select public.accept_invite('tok-ok', tests.get_user_id('nina')) $$, '42501', null,
  'end users cannot call accept_invite');

select tests.authenticate_as_service_role();
select is(public.accept_invite('tok-ok', tests.get_user_id('nina')), tests.id_of('teams','Acme'), 'accept returns the team id');
select throws_ok($$ select public.accept_invite('tok-ok', tests.get_user_id('oscar')) $$, 'P0001', 'invite_used: invite was already used');
select throws_ok($$ select public.accept_invite('tok-old', tests.get_user_id('oscar')) $$, 'P0001', 'invite_expired: invite has expired');
select throws_ok($$ select public.accept_invite('nope', tests.get_user_id('oscar')) $$, 'P0001', 'invite_not_found: invite does not exist');
select throws_ok($$ select public.accept_invite('tok-bob', tests.get_user_id('bob')) $$, 'P0001', 'already_member: you are already a member of this team');
-- accept_invite sets the joiner's claims until the end of the transaction: reset them now.
select tests.clear_authentication();
select is((select role::text from public.team_members where user_id = tests.get_user_id('nina')), 'member', 'joiner gets the invite role');
select is((select used_by from public.team_invites where token = 'tok-ok'), tests.get_user_id('nina'), 'invite records who used it');
select ok((select used_at is not null from public.team_invites where token = 'tok-ok'), 'invite is marked used');
select ok((select used_at is null from public.team_invites where token = 'tok-bob'), 'already_member does not consume the invite');
select is((select actor_id from public.activity_log where action = 'team_members.insert'
           and details->>'user_id' = tests.get_user_id('nina')::text), tests.get_user_id('nina'),
          'the joiner is the logged actor');

select * from finish();
rollback;
