-- Activity log: automatic logging triggers, denied-attempt RPC and read-only policy.
-- Nobody can write to activity_log directly: there are no insert/update/delete policies,
-- so only the security definer functions below can add rows.

-- Writes one activity_log row per change to cards, columns, card_comments and team_members.
-- Skips logging when the parent team/board/card is already gone (cascade deletes), because
-- inserting a row that references a deleted parent would violate the foreign keys.
create function private.log_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row jsonb := to_jsonb(coalesce(new, old));
  v_team_id uuid;
  v_board_id uuid;
  v_action text := tg_table_name || '.' || lower(tg_op);
  v_details jsonb;
begin
  -- Resolve team and board from the row.
  if tg_table_name = 'team_members' then
    v_team_id := (v_row->>'team_id')::uuid;
    v_details := jsonb_build_object('user_id', v_row->>'user_id', 'role', v_row->>'role');
  elsif tg_table_name = 'card_comments' then
    select c.board_id into v_board_id from public.cards c where c.id = (v_row->>'card_id')::uuid;
    if v_board_id is null then
      return coalesce(new, old); -- parent card is gone (cascade)
    end if;
    v_details := jsonb_build_object('id', v_row->>'id', 'body', left(v_row->>'body', 80));
  elsif tg_table_name = 'columns' then
    v_board_id := (v_row->>'board_id')::uuid;
    v_details := jsonb_build_object('id', v_row->>'id', 'name', left(v_row->>'name', 80));
  else -- cards
    v_board_id := (v_row->>'board_id')::uuid;
    v_details := jsonb_build_object('id', v_row->>'id', 'title', left(v_row->>'title', 80));
    if tg_op = 'UPDATE' and new.column_id is distinct from old.column_id then
      v_action := 'cards.move';
      v_details := v_details || jsonb_build_object('from_column', old.column_id, 'to_column', new.column_id);
    end if;
  end if;

  if v_board_id is not null then
    select b.team_id into v_team_id from public.boards b where b.id = v_board_id;
    if v_team_id is null then
      return coalesce(new, old); -- board is gone (cascade)
    end if;
  end if;

  -- Team is gone (team delete cascade): nothing to attach the entry to.
  if not exists (select 1 from public.teams t where t.id = v_team_id) then
    return coalesce(new, old);
  end if;

  insert into public.activity_log (team_id, board_id, actor_id, action, details, succeeded)
  values (v_team_id, v_board_id, (select auth.uid()), v_action, v_details, true);

  return coalesce(new, old);
end;
$$;

revoke execute on function private.log_activity() from public, anon, authenticated;

create trigger cards_log_activity
  after insert or update or delete on public.cards
  for each row execute function private.log_activity();
create trigger columns_log_activity
  after insert or update or delete on public.columns
  for each row execute function private.log_activity();
create trigger card_comments_log_activity
  after insert or update or delete on public.card_comments
  for each row execute function private.log_activity();
create trigger team_members_log_activity
  after insert or update or delete on public.team_members
  for each row execute function private.log_activity();

-- Records an attempt that the client saw denied (e.g. from the "forbidden actions" UI).
create function public.log_denied_attempt(p_board_id uuid, p_action text, p_details jsonb default '{}')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_team_id uuid;
  v_id uuid;
begin
  if p_action is null or length(p_action) > 64 then
    raise exception 'action must be at most 64 characters' using errcode = '22001';
  end if;

  -- A null p_details is treated as an empty object; anything else must be a small JSON object.
  p_details := coalesce(p_details, '{}');
  if jsonb_typeof(p_details) <> 'object' then
    raise exception 'details must be a JSON object' using errcode = '22023';
  end if;
  if pg_column_size(p_details) > 2048 then
    raise exception 'details must be at most 2048 bytes' using errcode = '22001';
  end if;

  select b.team_id into v_team_id from public.boards b where b.id = p_board_id;
  if v_team_id is null or not private.is_team_member(v_team_id) then
    raise exception 'not a member of this board''s team' using errcode = '42501';
  end if;

  insert into public.activity_log (team_id, board_id, actor_id, action, details, succeeded)
  values (v_team_id, p_board_id, (select auth.uid()), p_action, p_details, false)
  returning id into v_id;

  return v_id;
end;
$$;

revoke execute on function public.log_denied_attempt(uuid, text, jsonb) from public, anon;
grant execute on function public.log_denied_attempt(uuid, text, jsonb) to authenticated;

create policy activity_log_select on public.activity_log for select to authenticated
  using (private.is_team_member(team_id));
comment on policy activity_log_select on public.activity_log is 'Team members can read their team''s activity log. Nobody can insert, edit or delete entries directly.';
