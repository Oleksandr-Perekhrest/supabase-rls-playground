-- Live board activity: private Realtime channels authorized by RLS, plus the ghost roster RPC.
-- Each board has one private channel with topic 'board:<canonical lowercase uuid>'.

-- Returns the board id for exactly 'board:<canonical uuid>', otherwise null. Never raises: topics are client-controlled text.
create function private.topic_board(p_topic text)
returns uuid
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_topic is null or p_topic not like 'board:%' then
    return null;
  end if;
  v_id := substr(p_topic, 7)::uuid;
  -- canonical lowercase hyphenated form only
  if v_id::text <> substr(p_topic, 7) then
    return null;
  end if;
  return v_id;
exception when others then
  return null;
end;
$$;

revoke execute on function private.topic_board(text) from public;
grant execute on function private.topic_board(text) to anon, authenticated;

-- No extension filter on receive: Postgres Changes joins the same private channel.
create policy board_live_receive on realtime.messages for select to anon, authenticated
  using (private.can_read_board(private.topic_board((select realtime.topic()))));
comment on policy board_live_receive on realtime.messages is 'Anyone who can read the board can join its live channel (topic board:{board_uuid}) and hear broadcasts, presence and changes; outsiders and anon on a private board hear nothing.';

create policy board_live_send on realtime.messages for insert to authenticated
  with check (
    extension in ('broadcast', 'presence')
    and private.can_read_board(private.topic_board((select realtime.topic())))
  );
comment on policy board_live_send on realtime.messages is 'Any signed-in user who can read the board can send broadcast and presence on its live channel; anon can only listen.';

-- Anon cannot read profiles.kind, so the roster of ghost members is exposed through this RPC.
create function public.board_ghosts(p_board_id uuid)
returns table (display_name text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.display_name
  from public.boards b
  join public.team_members tm on tm.team_id = b.team_id
  join public.profiles p on p.id = tm.user_id
  where b.id = p_board_id
    and p.kind = 'ghost'
    and private.can_read_board(p_board_id)
  order by p.display_name
$$;

revoke execute on function public.board_ghosts(uuid) from public;
grant execute on function public.board_ghosts(uuid) to anon, authenticated;
