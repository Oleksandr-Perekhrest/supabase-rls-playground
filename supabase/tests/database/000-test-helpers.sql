begin;
create extension if not exists pgtap;

create schema if not exists tests;
grant usage on schema tests to anon, authenticated, service_role;
alter default privileges in schema tests grant execute on functions to anon, authenticated, service_role;

create or replace function tests.create_user(p_key text, p_kind text default 'regular')
returns uuid language plpgsql as $$
declare
  v_id uuid := gen_random_uuid();
  v_meta jsonb := jsonb_build_object('kind', p_kind);
begin
  if p_kind <> 'regular' then
    v_meta := v_meta || jsonb_build_object('demo_key', p_key);
  end if;
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
                          email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
                          created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated',
          p_key || '@test.local', '', now(), v_meta, '{}'::jsonb, now(), now());
  return v_id;
end $$;

create or replace function tests.get_user_id(p_key text)
returns uuid language sql stable security definer set search_path = '' as $$
  select id from auth.users where email = p_key || '@test.local'
$$;

create or replace function tests.authenticate_as(p_key text)
returns void language plpgsql as $$
declare
  v_id uuid := tests.get_user_id(p_key);
begin
  if v_id is null then
    raise exception 'tests.authenticate_as: no user with key %', p_key;
  end if;
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_id, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;

create or replace function tests.authenticate_as_anon()
returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end $$;

create or replace function tests.authenticate_as_service_role()
returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object('role', 'service_role')::text, true);
  perform set_config('role', 'service_role', true);
end $$;

create or replace function tests.clear_authentication()
returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

-- Acme fixture. Run as postgres, inside a transaction that is rolled back.
-- Users: alice (owner), bob (member), victor (viewer), eve (outsider, owns her own team).
create or replace function tests.make_acme()
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_alice uuid := tests.create_user('alice');
  v_bob uuid := tests.create_user('bob');
  v_victor uuid := tests.create_user('victor');
  v_eve uuid := tests.create_user('eve');
  v_team uuid;
  v_board uuid;
  v_col uuid;
begin
  -- the add_creator_as_owner trigger adds alice / eve as owners
  insert into public.teams (name, created_by) values ('Acme', v_alice) returning id into v_team;
  insert into public.team_members (team_id, user_id, role) values
    (v_team, v_bob, 'member'),
    (v_team, v_victor, 'viewer');
  insert into public.boards (team_id, name) values (v_team, 'Acme Board') returning id into v_board;
  insert into public.columns (board_id, name, position) values (v_board, 'Todo', 1) returning id into v_col;
  insert into public.cards (board_id, column_id, title, position, created_by)
    values (v_board, v_col, 'Acme card', 1, v_alice);
  insert into public.teams (name, created_by) values ('Eve Team', v_eve);
end $$;

-- Looks up a row id by name (title for cards), bypassing RLS. Raises if missing or ambiguous.
create or replace function tests.id_of(p_table text, p_name text)
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare
  v_col text := case p_table when 'cards' then 'title' else 'name' end;
  v_ids uuid[];
begin
  execute format('select coalesce(array_agg(id), ''{}'') from public.%I where %I = $1', p_table, v_col)
    into v_ids using p_name;
  if cardinality(v_ids) <> 1 then
    raise exception 'tests.id_of: % rows in % named %', cardinality(v_ids), p_table, p_name;
  end if;
  return v_ids[1];
end $$;

grant execute on all functions in schema tests to anon, authenticated, service_role;

select plan(1);
select pass('test helpers installed');
select * from finish();
commit;
