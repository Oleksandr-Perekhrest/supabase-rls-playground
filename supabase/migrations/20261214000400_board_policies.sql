-- Policies for boards, columns, cards, card_comments.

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

-- card_comments
create policy card_comments_select on public.card_comments for select to anon, authenticated
  using (private.can_read_board(private.card_board(card_id)));
comment on policy card_comments_select on public.card_comments is 'Anyone who can see a board can see the comments on its cards.';

create policy card_comments_insert on public.card_comments for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and private.board_role_at_least(private.card_board(card_id), 'member')
  );
comment on policy card_comments_insert on public.card_comments is 'Owners and members can comment on cards of their team''s boards, as themselves.';

create policy card_comments_update on public.card_comments for update to authenticated
  using (
    author_id = (select auth.uid())
    and private.board_role_at_least(private.card_board(card_id), 'member')
  )
  with check (
    author_id = (select auth.uid())
    and private.board_role_at_least(private.card_board(card_id), 'member')
  );
comment on policy card_comments_update on public.card_comments is 'You can edit only your own comments, while you are still an owner or member of the team.';

create policy card_comments_delete on public.card_comments for delete to authenticated
  using (
    author_id = (select auth.uid())
    or private.board_role_at_least(private.card_board(card_id), 'owner')
  );
comment on policy card_comments_delete on public.card_comments is 'Authors can delete their own comments; team owners can delete any comment on their boards.';
