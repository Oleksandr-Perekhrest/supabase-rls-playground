begin;
create extension if not exists pgtap;

create schema if not exists tests;
grant usage on schema tests to anon, authenticated;
alter default privileges in schema tests grant execute on functions to anon, authenticated;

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

create or replace function tests.clear_authentication()
returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

grant execute on all functions in schema tests to anon, authenticated;

select plan(1);
select pass('test helpers installed');
select * from finish();
commit;
