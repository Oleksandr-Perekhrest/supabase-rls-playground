-- Ghosts now tick every minute. The daily reset stays at 03:01 UTC; the guard keeps
-- ticks out of 03:00-03:02 UTC so a tick never races the reset.
create function private.ghost_tick_due(p_at timestamptz)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select not (
    (p_at at time zone 'utc')::time >= time '03:00:00'
    and (p_at at time zone 'utc')::time < time '03:03:00'
  );
$$;

revoke execute on function private.ghost_tick_due(timestamptz) from public, anon, authenticated;

select cron.alter_job(
  (select jobid from cron.job where jobname = 'ghost-tick'),
  schedule := '* * * * *',
  command := $$select private.invoke_edge_function('ghost-tick') where private.ghost_tick_due(now())$$
);
