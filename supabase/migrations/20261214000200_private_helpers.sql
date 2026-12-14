-- Private schema: helper functions and triggers. Not exposed through the API.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- Signup trigger: creates the profile for every new auth user.
-- SECURITY: kind and demo_key come only from raw_app_meta_data (server-set).
-- raw_user_meta_data is client-controlled and must never decide kind.
create function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name, kind, demo_key)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1)),
    coalesce((new.raw_app_meta_data->>'kind')::public.profile_kind, 'regular'),
    new.raw_app_meta_data->>'demo_key'
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- Keeps cards.updated_at current.
create function private.set_updated_at()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger cards_set_updated_at
  before update on public.cards
  for each row execute function private.set_updated_at();
