-- A reader is an account with a confirmed email address: the profile comes with the confirmation,
-- and accounts never confirmed are deleted after 30 days.
begin;
select plan(20);

create function pg_temp.sign_up(id uuid, username text, created timestamptz default now())
returns void language sql as
  $$ insert into auth.users (id, aud, role, email, raw_user_meta_data, created_at)
     values (id, 'authenticated', 'authenticated', username || '.' || right(id::text, 2) || '@example.test',
       jsonb_build_object('username', username, 'display_name', initcap(username)), created) $$;
create function pg_temp.confirm(account uuid) returns void language sql as
  $$ update auth.users set email_confirmed_at = now() where id = account $$;

-- ---------------------------------------------------------------------------
-- before the confirmation there is no reader
-- ---------------------------------------------------------------------------
select pg_temp.sign_up('20000000-0000-4000-8000-000000000001', 'sanja');
select pg_temp.sign_up('20000000-0000-4000-8000-000000000002', 'sanja');

select is((select count(*)::int from public.profiles where id::text like '20000000-%'), 0,
  'signing up makes no profile');
set local role anon;
select is((select count(*)::int from public.reader_cards where username = 'sanja'), 0,
  'guests find nobody by that name');
select is((select reader_count from public.site_totals), 6, 'and the site counts the others only');
reset role;

-- something else about the account changes
update auth.users set raw_user_meta_data = raw_user_meta_data || '{"x": 1}', updated_at = now()
  where id = '20000000-0000-4000-8000-000000000001';
select is((select count(*)::int from public.profiles where id::text like '20000000-%'), 0,
  'only the confirmation makes a profile');

-- ---------------------------------------------------------------------------
-- the confirmation; the username goes to the first who confirms
-- ---------------------------------------------------------------------------
select lives_ok($$ select pg_temp.confirm('20000000-0000-4000-8000-000000000002') $$,
  'the second account confirms first');
select results_eq(
  $$ select username, display_name from public.profiles where id = '20000000-0000-4000-8000-000000000002' $$,
  $$ values ('sanja'::text, 'Sanja'::text) $$, 'and gets the username');
set local role anon;
select is((select count(*)::int from public.reader_cards where username = 'sanja'), 1,
  'now guests find the reader');
select is((select reader_count from public.site_totals), 7, 'and the site counts them');
reset role;

select lives_ok($$ select pg_temp.confirm('20000000-0000-4000-8000-000000000001') $$,
  'the first account can still confirm');
select results_eq(
  $$ select username, display_name from public.profiles where id = '20000000-0000-4000-8000-000000000001' $$,
  $$ values (null::text, 'Sanja'::text) $$, 'and chooses a username on the welcome page');

update public.profiles set display_name = 'Sanja K.' where id = '20000000-0000-4000-8000-000000000002';
select lives_ok(
  $$ update auth.users set email_confirmed_at = now() + interval '1 day', email = 'new@example.test'
     where id = '20000000-0000-4000-8000-000000000002' $$, 'a new address, confirmed later');
select is((select display_name from public.profiles where id = '20000000-0000-4000-8000-000000000002'),
  'Sanja K.', 'leaves the profile as it is');

insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
  values ('20000000-0000-4000-8000-000000000003', 'g@example.test', now(), '{"full_name": "Vera V."}');
select results_eq(
  $$ select username, display_name from public.profiles where id = '20000000-0000-4000-8000-000000000003' $$,
  $$ values (null::text, 'Vera V.'::text) $$, 'an account that comes confirmed has a profile at once');

-- ---------------------------------------------------------------------------
-- accounts never confirmed
-- ---------------------------------------------------------------------------
select pg_temp.sign_up('20000000-0000-4000-8000-000000000011', 'old', now() - interval '31 days');
select pg_temp.sign_up('20000000-0000-4000-8000-000000000012', 'recent', now() - interval '29 days');
select pg_temp.sign_up('20000000-0000-4000-8000-000000000013', 'reader', now() - interval '31 days');
select pg_temp.confirm('20000000-0000-4000-8000-000000000013');

select is(private.delete_unconfirmed_accounts(), 1, 'one account is older than 30 days');
select is((select count(*)::int from auth.users where email like 'old.%'), 0, 'it is gone');
select is((select count(*)::int from auth.users where email like 'recent.%' or email like 'reader.%'), 2,
  'a recent one and a confirmed one stay');
select is(private.delete_unconfirmed_accounts(), 0, 'nothing is left to delete');

select results_eq(
  $$ select schedule, command, active from cron.job where jobname = 'delete-unconfirmed-accounts' $$,
  $$ values ('40 3 * * *'::text, 'select private.delete_unconfirmed_accounts()'::text, true) $$,
  'the job runs once a day');
select ok(
  not has_function_privilege('anon', 'private.delete_unconfirmed_accounts()', 'execute')
  and not has_function_privilege('authenticated', 'private.delete_unconfirmed_accounts()', 'execute'),
  'readers cannot start it');
select ok(
  not has_schema_privilege('anon', 'cron', 'usage')
  and not has_schema_privilege('authenticated', 'cron', 'usage'),
  'and have no access to the jobs');

select * from finish();
rollback;
