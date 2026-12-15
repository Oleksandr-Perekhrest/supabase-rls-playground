-- Plan 4: demo account restore, demo attachment paths and the reset_demo RPC.

-- Restores (or provisions on first run) the six demo/ghost accounts: email, password,
-- metadata, identities and profile. A visitor may have vandalised any of them; the daily
-- reset puts them back.
--
-- Why SQL and not the Auth Admin API: trigger lock_demo_credentials blocks credential
-- changes made by supabase_auth_admin (which the Admin API runs as). This function is
-- security definer and runs as postgres, so the lock lets it through.
--
-- Why bcrypt cost 10: GoTrue rehashes passwords with cost 4 or > 10 on sign-in. For a demo
-- account that rehash is a credential write by supabase_auth_admin, which the lock blocks,
-- so the sign-in would fail. A hash that already matches the password is left unchanged.
create function private.restore_demo_accounts(p_password text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v_id uuid;
  v_email text;
  v_hash text;
  v_match boolean;
begin
  if p_password is null or length(p_password) < 6 then
    raise exception 'restore_demo_accounts: password is required' using errcode = '22023';
  end if;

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
    v_email := r.key || '@demo.local';
    v_id := null;

    -- Found by demo_key first (the email may have been changed), else by email.
    select u.id, u.encrypted_password into v_id, v_hash
    from auth.users u where u.raw_app_meta_data ->> 'demo_key' = r.key
    order by u.created_at limit 1;
    if v_id is null then
      select u.id, u.encrypted_password into v_id, v_hash
      from auth.users u where u.email = v_email
      limit 1;
    end if;

    if v_id is null then
      -- Provision. The signup trigger (handle_new_user) creates the profile.
      v_id := gen_random_uuid();
      insert into auth.users (
        instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
        raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
        confirmation_token, recovery_token, email_change_token_new, email_change
      ) values (
        '00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated',
        v_email, extensions.crypt(p_password, extensions.gen_salt('bf', 10)), now(),
        jsonb_build_object('provider', 'email', 'providers', jsonb_build_array('email'),
                           'kind', r.kind, 'demo_key', r.key),
        jsonb_build_object('display_name', r.display_name),
        now(), now(), '', '', '', ''
      );
    else
      -- crypt() raises (e.g. "invalid salt") on '' and malformed hashes: treat that as no match,
      -- so one bad hash never aborts the nightly reset.
      begin
        v_match := v_hash is not null and extensions.crypt(p_password, v_hash) = v_hash;
      exception when others then
        v_match := false;
      end;

      update auth.users u set
        email = v_email,
        encrypted_password = case when v_match then u.encrypted_password
                                  else extensions.crypt(p_password, extensions.gen_salt('bf', 10)) end,
        phone = null,
        email_change = '',
        email_change_token_new = '',
        email_change_token_current = '',
        phone_change = '',
        phone_change_token = '',
        -- NULL in these breaks GoTrue sign-in.
        confirmation_token = coalesce(u.confirmation_token, ''),
        recovery_token = coalesce(u.recovery_token, ''),
        reauthentication_token = coalesce(u.reauthentication_token, ''),
        banned_until = null,
        email_confirmed_at = coalesce(u.email_confirmed_at, now()),
        raw_app_meta_data = coalesce(u.raw_app_meta_data, '{}'::jsonb)
          || jsonb_build_object('provider', 'email', 'providers', jsonb_build_array('email'),
                                'kind', r.kind, 'demo_key', r.key),
        raw_user_meta_data = jsonb_build_object('display_name', r.display_name),
        updated_at = now()
      where u.id = v_id;
    end if;

    -- Identities: only the email identity, pointing at the canonical email.
    delete from auth.identities i where i.user_id = v_id and i.provider <> 'email';
    update auth.identities i
    set identity_data = i.identity_data || jsonb_build_object('email', v_email),
        updated_at = now()
    where i.user_id = v_id and i.provider = 'email';
    if not found then
      insert into auth.identities (
        id, user_id, provider, provider_id, identity_data, last_sign_in_at, created_at, updated_at
      ) values (
        gen_random_uuid(), v_id, 'email', v_id::text,
        jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true),
        now(), now(), now()
      );
    end if;

    -- MFA factors, passkeys and pending one-time tokens a vandal may have added.
    delete from auth.mfa_factors f where f.user_id = v_id;
    -- auth.webauthn_credentials is new in GoTrue; a hosted project on an older Auth version may
    -- not have it yet. A static reference would make the whole function (and so the nightly
    -- reset) fail there, so the delete is dynamic and runs only when the table exists.
    if to_regclass('auth.webauthn_credentials') is not null then
      execute 'delete from auth.webauthn_credentials where user_id = $1' using v_id;
    end if;
    delete from auth.one_time_tokens o where o.user_id = v_id;

    insert into public.profiles (id, display_name, avatar_url, kind, demo_key)
    values (v_id, r.display_name, null, r.kind::public.profile_kind, r.key)
    on conflict (id) do update set
      display_name = excluded.display_name,
      avatar_url = null,
      kind = excluded.kind,
      demo_key = excluded.demo_key;

    -- Sessions idle for over a day. GoTrue's refresh writes refreshed_at (timestamp without
    -- time zone, UTC) and probably not updated_at. Refresh tokens cascade.
    delete from auth.sessions s
    where s.user_id = v_id
      and greatest(s.created_at, s.updated_at, s.refreshed_at at time zone 'UTC') < now() - interval '1 day';
  end loop;
end;
$$;

revoke execute on function private.restore_demo_accounts(text) from public, anon, authenticated;

-- Names of storage objects the daily reset removes: every card-attachments object whose first
-- folder is not the id of a regular (is_demo = false) team. Demo team ids change on every
-- reset, so "not a regular team's folder" also covers demo teams, deleted teams and malformed
-- paths, and orphans left by a half-failed run are swept the next time.
create function public.demo_attachment_paths()
returns setof text
language sql
stable
security definer
set search_path = ''
as $$
  select o.name
  from storage.objects o
  where o.bucket_id = 'card-attachments'
    and not exists (
      select 1 from public.teams t
      where not t.is_demo
        and t.id = private.try_uuid((storage.foldername(o.name))[1])
    )
$$;

comment on function public.demo_attachment_paths() is
  'Called by the reset-demo Edge Function with the service role: lists card-attachments objects '
  'outside regular teams'' folders, which it then removes through the Storage API (a SQL delete '
  'would leave the files behind). Service role only: it exposes paths across all teams.';

revoke execute on function public.demo_attachment_paths() from public, anon, authenticated;
grant execute on function public.demo_attachment_paths() to service_role;

-- Daily reset: restore demo accounts, then wipe and re-seed the demo data.
create function public.reset_demo(p_password text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.restore_demo_accounts(p_password);
  perform private.reset_demo_data();
end;
$$;

comment on function public.reset_demo(text) is
  'Called by the reset-demo Edge Function with the service role (after removing demo '
  'attachments): restores the demo/ghost accounts with DEMO_PASSWORD and re-seeds the demo '
  'teams. Service role only: it rewrites credentials and deletes all demo data.';

revoke execute on function public.reset_demo(text) from public, anon, authenticated;
grant execute on function public.reset_demo(text) to service_role;
