-- Local dev only: demo auth users and shared demo data.
-- Password for all demo users is the dev-only 'local-dev-password'. Never use it elsewhere.
-- Accounts and seed content are defined once, in the migrations; the daily reset uses the same functions.

select private.restore_demo_accounts('local-dev-password');
select private.seed_demo_data();
