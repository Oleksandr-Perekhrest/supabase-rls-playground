-- Local dev only: demo auth users and shared demo data.
-- Password for all demo users is the dev-only 'local-dev-password'. Never use it elsewhere.

do $$
declare
  r record;
  v_id uuid;
begin
  for r in
    select * from (values
      ('alice', 'Alice', 'demo'),
      ('bob', 'Bob', 'demo'),
      ('victor', 'Victor', 'demo'),
      ('eve', 'Eve', 'demo'),
      ('dan', 'Dan', 'ghost'),
      ('olena', 'Olena', 'ghost')
    ) as t(key, display_name, kind)
  loop
    v_id := gen_random_uuid();
    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change
    ) values (
      '00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated',
      r.key || '@demo.local', extensions.crypt('local-dev-password', extensions.gen_salt('bf')), now(),
      jsonb_build_object('provider', 'email', 'providers', jsonb_build_array('email'),
                         'kind', r.kind, 'demo_key', r.key),
      jsonb_build_object('display_name', r.display_name),
      now(), now(), '', '', '', ''
    );
    insert into auth.identities (
      id, user_id, provider, provider_id, identity_data, last_sign_in_at, created_at, updated_at
    ) values (
      gen_random_uuid(), v_id, 'email', v_id::text,
      jsonb_build_object('sub', v_id::text, 'email', r.key || '@demo.local', 'email_verified', true),
      now(), now(), now()
    );
  end loop;
end $$;

select private.seed_demo_data();
