begin;
select plan(1);

select set_eq(
  $$ select tablename::text from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' $$,
  array['cards', 'columns', 'card_comments', 'activity_log'],
  'supabase_realtime publishes exactly the board tables'
);

select * from finish();
rollback;
