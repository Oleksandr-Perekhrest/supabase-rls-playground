-- Policies for boards, columns, cards, card_comments (comments policies come with Task 5).

-- Column privileges: parent keys are immutable, so cards cannot move across boards/teams
-- and boards cannot change team.
revoke update on public.boards, public.columns, public.cards, public.card_comments from anon, authenticated;
grant update (name, is_public) on public.boards to authenticated;
grant update (name, position) on public.columns to authenticated;
grant update (column_id, title, description, position, assignee_id) on public.cards to authenticated;
grant update (body) on public.card_comments to authenticated;

-- boards
create policy boards_select on public.boards for select to anon, authenticated
  using (private.can_read_board(id));
comment on policy boards_select on public.boards is 'Team members can see their team''s boards; anyone can see public boards.';

create policy boards_insert on public.boards for insert to authenticated
  with check (private.has_role_at_least(team_id, 'member'));
comment on policy boards_insert on public.boards is 'Owners and members can create boards in their team.';

create policy boards_update on public.boards for update to authenticated
  using (private.has_role_at_least(team_id, 'member'))
  with check (private.has_role_at_least(team_id, 'member'));
comment on policy boards_update on public.boards is 'Owners and members can edit boards in their team (making a board public is further restricted to owners by a trigger).';

create policy boards_delete on public.boards for delete to authenticated
  using (private.has_role_at_least(team_id, 'owner'));
comment on policy boards_delete on public.boards is 'Only team owners can delete boards.';

-- columns
create policy columns_select on public.columns for select to anon, authenticated
  using (private.can_read_board(board_id));
comment on policy columns_select on public.columns is 'Anyone who can see a board can see its columns.';

create policy columns_insert on public.columns for insert to authenticated
  with check (private.board_role_at_least(board_id, 'member'));
comment on policy columns_insert on public.columns is 'Owners and members can add columns to their team''s boards.';

create policy columns_update on public.columns for update to authenticated
  using (private.board_role_at_least(board_id, 'member'))
  with check (private.board_role_at_least(board_id, 'member'));
comment on policy columns_update on public.columns is 'Owners and members can rename and reorder columns on their team''s boards.';

create policy columns_delete on public.columns for delete to authenticated
  using (private.board_role_at_least(board_id, 'owner'));
comment on policy columns_delete on public.columns is 'Only team owners can delete columns.';

-- cards
create policy cards_select on public.cards for select to anon, authenticated
  using (private.can_read_board(board_id));
comment on policy cards_select on public.cards is 'Anyone who can see a board can see its cards.';

create policy cards_insert on public.cards for insert to authenticated
  with check (
    private.board_role_at_least(board_id, 'member')
    and private.column_in_board(column_id, board_id)
    and (assignee_id is null or private.is_member_of_board_team(assignee_id, board_id))
    and created_by = (select auth.uid())
  );
comment on policy cards_insert on public.cards is 'Owners and members can create cards, as themselves, in a column of that board; the assignee must be a team member.';

create policy cards_update on public.cards for update to authenticated
  using (private.board_role_at_least(board_id, 'member'))
  with check (
    private.board_role_at_least(board_id, 'member')
    and private.column_in_board(column_id, board_id)
    and (assignee_id is null or private.is_member_of_board_team(assignee_id, board_id))
  );
comment on policy cards_update on public.cards is 'Owners and members can edit cards; the column must belong to the card''s board and the assignee must be a team member.';

create policy cards_delete on public.cards for delete to authenticated
  using (
    private.board_role_at_least(board_id, 'owner')
    or (private.board_role_at_least(board_id, 'member') and created_by = (select auth.uid()))
  );
comment on policy cards_delete on public.cards is 'Owners can delete any card; members can delete only cards they created.';
