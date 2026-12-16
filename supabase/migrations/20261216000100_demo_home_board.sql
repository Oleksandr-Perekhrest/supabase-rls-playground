-- The board a demo user lands on after a demo login: the first board (private before public) of a
-- demo team the caller belongs to. The membership join is required because boards_select_public
-- lets everyone read Acme's public board. Null for non-demo users.
create function public.demo_home_board_id() returns uuid
language sql stable security invoker set search_path = ''
as $$
  select b.id
  from public.boards b
  join public.teams t on t.id = b.team_id
  join public.team_members tm on tm.team_id = t.id
  where t.is_demo and tm.user_id = (select auth.uid())
  order by b.is_public, b.created_at, b.id
  limit 1
$$;

revoke execute on function public.demo_home_board_id() from public, anon;
grant execute on function public.demo_home_board_id() to authenticated;
