-- How much one reader may send to others (private.limit_writes) and how many avatar files they may
-- keep. now() stands still inside a transaction, so everything here falls into the same period.
-- From the seed: marko_sf is a friend of boban, milica and boban have nothing in common yet.
begin;
select plan(22);

create function pg_temp.reader(name text) returns uuid language sql security definer as
  $$ select id from public.profiles where username = name $$;
create function pg_temp.act_as(name text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', pg_temp.reader(name), 'role', 'authenticated')::text, true);
end $$;
-- as if the reader had already sent this many, both this hour and today
create function pg_temp.used(name text, what text, hour int, day int) returns void
language sql security definer as $$
  insert into public.lookup_usage (reader_id, kind, seconds, started_at, used)
  select pg_temp.reader(name), what, r.seconds,
    to_timestamp(floor(extract(epoch from now()) / r.seconds) * r.seconds), r.used
  from (values (3600, hour), (86400, day)) as r(seconds, used)
  on conflict on constraint lookup_usage_pkey do update set used = excluded.used
$$;
create function pg_temp.count_of(name text, what text) returns int language sql security definer as
  $$ select used from public.lookup_usage
     where reader_id = pg_temp.reader(name) and kind = what and seconds = 3600 $$;
grant execute on all functions in schema pg_temp to authenticated;

-- ---------------------------------------------------------------------------
-- messages
-- ---------------------------------------------------------------------------
select is((select count(*)::int from public.lookup_usage), 0, 'the seed counts for nobody');

create function pg_temp.write_to(name text) returns void language sql as
  $$ insert into public.messages (sender_id, recipient_id, body)
     values (auth.uid(), pg_temp.reader(name), 'Zdravo') $$;

set local role authenticated;
select pg_temp.act_as('boban');
select lives_ok($$ select pg_temp.write_to('marko_sf') $$, 'a message is sent');
select is(pg_temp.count_of('boban', 'message'), 1, 'and counted');
select throws_ok($$ select pg_temp.write_to('milica') $$, '42501', null,
  'one the policy refuses is not sent');
select is(pg_temp.count_of('boban', 'message'), 1, 'and not counted');

select pg_temp.used('boban', 'message', 199, 199);
select lives_ok($$ select pg_temp.write_to('marko_sf') $$, 'the 200th message in an hour is sent');
select throws_ok($$ select pg_temp.write_to('marko_sf') $$, 'PT429', 'too_many', 'the next one is not');
select pg_temp.act_as('marko_sf');
select lives_ok($$ select pg_temp.write_to('boban') $$, 'another reader has a count of their own');

select pg_temp.used('boban', 'message', 1, 999);
select pg_temp.act_as('boban');
select lives_ok($$ select pg_temp.write_to('marko_sf') $$, 'the 1000th message in a day is sent');
select throws_ok($$ select pg_temp.write_to('marko_sf') $$, 'PT429', 'too_many', 'the next one is not');

-- several rows in one request count one by one
select pg_temp.used('boban', 'message', 199, 199);
select throws_ok(
  $$ insert into public.messages (sender_id, recipient_id, body)
     select auth.uid(), pg_temp.reader('marko_sf'), 'x' from generate_series(1, 2) $$,
  'PT429', 'too_many', 'many messages in one request do not get around the count');

-- ---------------------------------------------------------------------------
-- friend requests: a withdrawn one counts too
-- ---------------------------------------------------------------------------
select lives_ok(
  $$ insert into public.friendships (requester_id, addressee_id) values (auth.uid(), pg_temp.reader('milica')) $$,
  'a friend request is sent');
delete from public.friendships
  where requester_id = auth.uid() and addressee_id = pg_temp.reader('milica');
select is(pg_temp.count_of('boban', 'friend'), 1, 'it counts after it is withdrawn');
select pg_temp.used('boban', 'friend', 30, 30);
select throws_ok(
  $$ insert into public.friendships (requester_id, addressee_id) values (auth.uid(), pg_temp.reader('milica')) $$,
  'PT429', 'too_many', 'at most 30 an hour');

-- ---------------------------------------------------------------------------
-- trade requests
-- ---------------------------------------------------------------------------
reset role;
delete from public.trade_requests;
update public.user_books set available_for_trade = true, condition = 'used'
  where user_id = pg_temp.reader('marko_sf') and status = 'owned';
create function pg_temp.ask() returns void language sql as
  $$ insert into public.trade_requests (requester_id, owner_id, book_id, gift)
     select auth.uid(), ub.user_id, ub.book_id, true from public.user_books ub
     where ub.user_id = pg_temp.reader('marko_sf') and ub.status = 'owned'
       and not exists (select 1 from public.trade_requests t where t.book_id = ub.book_id)
     order by ub.book_id limit 1 $$;
set local role authenticated;
select lives_ok($$ select pg_temp.ask() $$, 'a trade request is sent');
select is(pg_temp.count_of('boban', 'trade'), 1, 'and counted');
select pg_temp.used('boban', 'trade', 1, 100);
select throws_ok($$ select pg_temp.ask() $$, 'PT429', 'too_many', 'at most 100 a day');

-- ---------------------------------------------------------------------------
-- avatar files
-- ---------------------------------------------------------------------------
create function pg_temp.upload(file text) returns void language sql as
  $$ insert into storage.objects (bucket_id, name, owner_id)
     values ('avatars', auth.uid() || '/' || file, auth.uid()::text) $$;
select lives_ok(
  $$ select pg_temp.upload('1.webp'), pg_temp.upload('2.webp'), pg_temp.upload('3.webp'),
       pg_temp.upload('4.webp'), pg_temp.upload('deeper/5.webp') $$,
  'five files fit');
select throws_ok($$ select pg_temp.upload('6.webp') $$, '42501', null, 'a sixth does not');
select pg_temp.act_as('marko_sf');
select lives_ok($$ select pg_temp.upload('1.webp') $$, 'another reader has room of their own');

select throws_ok(
  $$ update public.profiles set avatar_url = 'https://' || repeat('x', 500) where id = auth.uid() $$,
  '23514', null, 'the address of the picture has a length');
reset role;
select ok(
  not has_function_privilege('authenticated', 'private.limit_writes()', 'execute')
  and not has_function_privilege('anon', 'private.avatar_files()', 'execute'),
  'the functions behind the limits are not for calling');

select * from finish();
rollback;
