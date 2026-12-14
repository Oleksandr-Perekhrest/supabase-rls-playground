-- Policies for teams, team_members, team_invites, profiles.

-- teams
create policy teams_select on public.teams for select to authenticated
  using (private.is_team_member(id));
comment on policy teams_select on public.teams is 'Team members can see their teams.';

create policy teams_insert on public.teams for insert to authenticated
  with check (created_by = (select auth.uid()));
comment on policy teams_insert on public.teams is 'Any signed-in user can create a team as themselves.';

create policy teams_update on public.teams for update to authenticated
  using (private.has_role_at_least(id, 'owner'))
  with check (private.has_role_at_least(id, 'owner'));
comment on policy teams_update on public.teams is 'Only team owners can rename the team.';

create policy teams_delete on public.teams for delete to authenticated
  using (private.has_role_at_least(id, 'owner'));
comment on policy teams_delete on public.teams is 'Only team owners can delete the team.';

-- team_members
create policy team_members_select on public.team_members for select to authenticated
  using (private.is_team_member(team_id));
comment on policy team_members_select on public.team_members is 'Team members can see who else is in their team.';

create policy team_members_insert on public.team_members for insert to authenticated
  with check (private.has_role_at_least(team_id, 'owner'));
comment on policy team_members_insert on public.team_members is 'Only team owners can add members.';

create policy team_members_update on public.team_members for update to authenticated
  using (private.has_role_at_least(team_id, 'owner'))
  with check (private.has_role_at_least(team_id, 'owner'));
comment on policy team_members_update on public.team_members is 'Only team owners can change member roles.';

-- Membership rows can only change role; moving a row to another team or user is not allowed.
revoke update on public.team_members from anon, authenticated;
grant update (role) on public.team_members to authenticated;

create policy team_members_delete on public.team_members for delete to authenticated
  using (private.has_role_at_least(team_id, 'owner') or user_id = (select auth.uid()));
comment on policy team_members_delete on public.team_members is 'Owners can remove members; anyone can remove themselves (leave the team).';

-- team_invites (no update policy: invites are only consumed by the accept-invite Edge Function)
create policy team_invites_select on public.team_invites for select to authenticated
  using (private.has_role_at_least(team_id, 'owner'));
comment on policy team_invites_select on public.team_invites is 'Only team owners can see invites.';

create policy team_invites_insert on public.team_invites for insert to authenticated
  with check (private.has_role_at_least(team_id, 'owner') and created_by = (select auth.uid()));
comment on policy team_invites_insert on public.team_invites is 'Only team owners can create invites, as themselves.';

create policy team_invites_delete on public.team_invites for delete to authenticated
  using (private.has_role_at_least(team_id, 'owner'));
comment on policy team_invites_delete on public.team_invites is 'Only team owners can revoke invites.';

-- profiles
create policy profiles_select on public.profiles for select to anon, authenticated
  using (id = (select auth.uid()) or private.shares_team_with(id) or private.is_public_profile(id));
comment on policy profiles_select on public.profiles is 'You can see your own profile, profiles of people who share a team with you, and assignees or commenters on public boards.';

create policy profiles_update on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));
comment on policy profiles_update on public.profiles is 'You can update only your own profile (display name and avatar only, enforced by column grants).';

-- Anonymous visitors (public boards) may see display names and avatars only, never kind or demo_key.
revoke select on public.profiles from anon;
grant select (id, display_name, avatar_url) on public.profiles to anon;
