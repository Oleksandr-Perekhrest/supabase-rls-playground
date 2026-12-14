-- Core schema: enums, tables, indexes, RLS enabled, column privileges.
-- Policies are added in later migrations; with RLS on and no policy, access is denied by default.

-- Functions created in the future are not executable by API roles unless explicitly granted.
alter default privileges in schema public revoke execute on functions from anon, authenticated, public;

create type public.team_role as enum ('owner', 'member', 'viewer');
create type public.profile_kind as enum ('regular', 'demo', 'ghost');

create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  display_name text not null check (length(display_name) between 1 and 80),
  avatar_url text check (length(avatar_url) <= 500),
  kind public.profile_kind not null default 'regular',
  demo_key text unique,
  created_at timestamptz not null default now()
);

create table public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 80),
  created_by uuid not null default auth.uid() references public.profiles,
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.team_members (
  team_id uuid not null references public.teams on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  role public.team_role not null,
  created_at timestamptz not null default now(),
  primary key (team_id, user_id)
);

create table public.team_invites (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams on delete cascade,
  role public.team_role not null check (role <> 'owner'),
  -- gen_random_bytes lives in the "extensions" schema on Supabase
  token text not null unique default encode(extensions.gen_random_bytes(24), 'hex'),
  created_by uuid not null default auth.uid() references public.profiles,
  expires_at timestamptz not null default now() + interval '7 days',
  used_at timestamptz,
  used_by uuid references public.profiles,
  created_at timestamptz not null default now()
);

create table public.boards (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams on delete cascade,
  name text not null check (length(name) between 1 and 80),
  is_public boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.columns (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.boards on delete cascade,
  name text not null check (length(name) between 1 and 80),
  position double precision not null,
  created_at timestamptz not null default now()
);

create table public.cards (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.boards on delete cascade,
  column_id uuid not null references public.columns on delete cascade,
  title text not null check (length(title) between 1 and 200),
  description text not null default '' check (length(description) <= 5000),
  position double precision not null,
  assignee_id uuid references public.profiles on delete set null,
  created_by uuid not null default auth.uid() references public.profiles,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table public.card_comments (
  id uuid primary key default gen_random_uuid(),
  card_id uuid not null references public.cards on delete cascade,
  author_id uuid not null default auth.uid() references public.profiles,
  body text not null check (length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);

create table public.activity_log (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams on delete cascade,
  board_id uuid references public.boards on delete cascade,
  actor_id uuid references public.profiles on delete set null,
  action text not null,
  details jsonb not null default '{}',
  succeeded boolean not null,
  created_at timestamptz not null default now()
);

-- Indexes on every foreign key column (team_members.team_id is covered by the primary key).
create index on public.teams (created_by);
create index on public.team_members (user_id);
create index on public.team_invites (team_id);
create index on public.team_invites (created_by);
create index on public.team_invites (used_by);
create index on public.boards (team_id);
create index on public.columns (board_id);
create index on public.cards (board_id);
create index on public.cards (column_id);
create index on public.cards (assignee_id);
create index on public.cards (created_by);
create index on public.card_comments (card_id);
create index on public.card_comments (author_id);
create index on public.activity_log (team_id);
create index on public.activity_log (board_id);
create index on public.activity_log (actor_id);

-- Row level security: enabled everywhere, default deny.
alter table public.profiles enable row level security;
alter table public.teams enable row level security;
alter table public.team_members enable row level security;
alter table public.team_invites enable row level security;
alter table public.boards enable row level security;
alter table public.columns enable row level security;
alter table public.cards enable row level security;
alter table public.card_comments enable row level security;
alter table public.activity_log enable row level security;

-- Column privileges: users may only touch the columns listed here, regardless of RLS.
-- profiles: kind, demo_key and id can never be changed by end users.
revoke update on public.profiles from anon, authenticated;
grant update (display_name, avatar_url) on public.profiles to authenticated;
-- teams: users may only set/change the name; created_by and is_demo are server-controlled.
revoke insert, update on public.teams from anon, authenticated;
grant insert (name), update (name) on public.teams to authenticated;
