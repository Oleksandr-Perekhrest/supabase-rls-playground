begin;
select plan(1);
select is_empty(
  $$ select tablename from pg_tables
     where schemaname = 'public' and rowsecurity = false $$,
  'every public table has RLS enabled'
);
select * from finish();
rollback;
