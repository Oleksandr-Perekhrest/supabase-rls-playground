-- Only team members (owners, members, viewers) may speak on a board's live channel.
-- Before this, any signed-in reader of a public board could send, so an outsider could post
-- signals under someone else's name (e.g. a fake "Alice: DENIED") to every viewer.
-- Signed-in outsiders and anon still listen on public boards through board_live_receive.
drop policy board_live_send on realtime.messages;

create policy board_live_send on realtime.messages for insert to authenticated
  with check (
    extension in ('broadcast', 'presence')
    and private.is_team_member(private.board_team(private.topic_board((select realtime.topic()))))
  );
comment on policy board_live_send on realtime.messages is 'Only members of the board''s team (any role) can send broadcast and presence on its live channel; outsiders and anon can only listen, even on a public board.';
