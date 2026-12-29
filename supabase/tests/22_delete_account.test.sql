-- A reader deletes their own account: with a fresh sign-in, without leaving a picture behind, and
-- nothing of theirs stays with the others.
-- Readers from the seed: Boban ...0001, Ana ...0002.
begin;
select plan(22);

create function pg_temp.act_as(reader text, method text default 'password', ago interval default '0')
returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object(
    'sub', reader, 'role', 'authenticated',
    'amr', jsonb_build_array(jsonb_build_object(
      'method', method, 'timestamp', extract(epoch from now() - ago)::bigint)))::text, true);
end $$;

-- ---------------------------------------------------------------------------
-- who may call it
-- ---------------------------------------------------------------------------
select function_privs_are('public', 'delete_account', '{}', 'anon', '{}', 'a guest may not');
select function_privs_are('public', 'delete_account', '{}', 'authenticated', '{EXECUTE}', 'a reader may');

-- everything Boban has, so that there is something to lose
insert into public.messages (sender_id, recipient_id, body) values
  ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', 'from Boban'),
  ('00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000001', 'to Boban');
update public.books set added_by = '00000000-0000-4000-8000-000000000001' where slug = 'dune';
insert into storage.objects (bucket_id, name, owner_id)
  values ('avatars', '00000000-0000-4000-8000-000000000001/me.webp', '00000000-0000-4000-8000-000000000001');
select cmp_ok((select count(*)::int from public.user_books where user_id = '00000000-0000-4000-8000-000000000001'),
  '>', 0, 'Boban has books');
select cmp_ok((select count(*)::int from public.reviews where user_id = '00000000-0000-4000-8000-000000000001'),
  '>', 0, 'and reviews');
create temp table others as
  select (select count(*) from public.books) as books,
         (select count(*) from public.user_books where user_id <> '00000000-0000-4000-8000-000000000001') as shelved,
         (select count(*) from public.profiles) as readers;

-- ---------------------------------------------------------------------------
-- not without a fresh sign-in
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated"}', true);
select throws_ok('select public.delete_account()', 'PT401', 'signed_out', 'somebody has to be signed in');
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select throws_ok('select public.delete_account()', 'PT403', 'sign_in_again',
  'a session that does not say how it began is not enough');
select pg_temp.act_as('00000000-0000-4000-8000-000000000001', 'password', '6 minutes');
select throws_ok('select public.delete_account()', 'PT403', 'sign_in_again', 'nor one from before');
select pg_temp.act_as('00000000-0000-4000-8000-000000000001', 'otp');
select throws_ok('select public.delete_account()', 'PT403', 'sign_in_again', 'nor one from a link in an email');

-- ---------------------------------------------------------------------------
-- not while a picture is there
-- ---------------------------------------------------------------------------
select pg_temp.act_as('00000000-0000-4000-8000-000000000001');
select throws_ok('select public.delete_account()', 'PT409', 'picture_left', 'the picture goes first');
reset role;
select is((select count(*)::int from auth.users where id = '00000000-0000-4000-8000-000000000001'), 1,
  'so far nothing is deleted');
select set_config('storage.allow_delete_query', 'true', true);
delete from storage.objects where name like '00000000-0000-4000-8000-000000000001/%';

-- ---------------------------------------------------------------------------
-- the account goes, with everything
-- ---------------------------------------------------------------------------
set local role authenticated;
select lives_ok('select public.delete_account()', 'with the password just entered it is deleted');
reset role;

select is((select count(*)::int from auth.users where id = '00000000-0000-4000-8000-000000000001'), 0, 'the account');
select is((select count(*)::int from auth.identities where user_id = '00000000-0000-4000-8000-000000000001'), 0,
  'its email address');
select is((select count(*)::int from public.profiles where id = '00000000-0000-4000-8000-000000000001'), 0, 'the profile');
select is((select count(*)::int from public.user_books where user_id = '00000000-0000-4000-8000-000000000001')
  + (select count(*)::int from public.reviews where user_id = '00000000-0000-4000-8000-000000000001'), 0,
  'the shelves and the reviews');
select is((select count(*)::int from public.messages
  where '00000000-0000-4000-8000-000000000001' in (sender_id, recipient_id)), 0,
  'the messages, also the ones the other reader wrote');
select is((select count(*)::int from public.trade_requests
  where '00000000-0000-4000-8000-000000000001' in (requester_id, owner_id)), 0, 'the trades');
select is((select count(*)::int from public.friendships
  where '00000000-0000-4000-8000-000000000001' in (requester_id, addressee_id)), 0, 'the friendships');

-- ---------------------------------------------------------------------------
-- and nobody else loses anything
-- ---------------------------------------------------------------------------
select is((select count(*) from public.books), (select books from others), 'every book stays in the catalogue');
select is((select added_by from public.books where slug = 'dune'), null, 'without the name of who described it');
select is((select count(*) from public.user_books), (select shelved from others), 'the others keep their shelves');
select is((select count(*) from public.profiles), (select readers - 1 from others), 'and one reader is gone');

select * from finish();
rollback;
