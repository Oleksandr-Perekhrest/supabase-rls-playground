-- Realtime: publish the board tables. Delivery is still filtered by each subscriber's RLS.
-- DELETE is deliberately not consumed by the client (see web/src/boards/useBoardRealtime.ts).
do $$
declare
  t text;
begin
  foreach t in array array['cards', 'columns', 'card_comments', 'activity_log'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end
$$;
