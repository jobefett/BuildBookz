-- Redesign, step 3: what the home page and the book page read. Readers from the seed:
-- Boban ...0001 (friends with Ana ...0002 and Marko ...0003), Jelena ...0004, Nikola ...0005
-- (asked Boban to be friends), Milica ...0006 (no friends).
begin;
select plan(31);

create function pg_temp.sign_in(reader text) returns void language sql as $$
  select set_config('request.jwt.claims',
    format('{"sub":"00000000-0000-4000-8000-00000000000%s","role":"authenticated"}', reader), true);
$$;

-- ---------------------------------------------------------------------------
-- who may call what
-- ---------------------------------------------------------------------------
select ok(
  not has_function_privilege('anon', 'public.friends_feed()', 'execute')
  and not has_function_privilege('anon', 'public.friends_books()', 'execute')
  and not has_function_privilege('anon', 'public.wished_offers()', 'execute'),
  'guests have no friends and no wishes');
select ok(
  has_function_privilege('authenticated', 'public.friends_feed()', 'execute')
  and has_function_privilege('authenticated', 'public.friends_books()', 'execute')
  and has_function_privilege('authenticated', 'public.wished_offers()', 'execute'),
  'signed-in readers read their friends'' news and the offers they wish for');
select ok(
  has_function_privilege('anon', 'public.similar_books(uuid)', 'execute')
  and has_function_privilege('anon', 'public.shelf_previews(uuid[], int)', 'execute'),
  'similar books and shelves in miniature are public');
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prosecdef
     and p.proname in ('friends_feed', 'friends_books', 'wished_offers', 'similar_books', 'shelf_previews')),
  0, 'every one of them runs with the caller''s own rights');

-- ---------------------------------------------------------------------------
-- friends_feed()
-- ---------------------------------------------------------------------------
-- Ana adds three books and rates two in one evening, one of them with a text
insert into public.books (id, slug, title, authors) values
  ('10000000-0000-4000-8000-0000000000a1', 'feed-1', 'Feed one', '{"A One"}'),
  ('10000000-0000-4000-8000-0000000000a2', 'feed-2', 'Feed two', '{"A Two"}'),
  ('10000000-0000-4000-8000-0000000000a3', 'feed-3', 'Feed three', '{"A Three"}');
insert into public.user_books (user_id, book_id, status, created_at) values
  ('00000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-0000000000a1', 'owned', '2027-01-10T18:00:00Z'),
  ('00000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-0000000000a2', 'owned', '2027-01-10T18:05:00Z'),
  ('00000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-0000000000a3', 'owned', '2027-01-10T18:10:00Z'),
  ('00000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-0000000000a1', 'owned', '2027-01-10T19:00:00Z');
alter table public.reviews disable trigger reviews_touch;
insert into public.reviews (user_id, book_id, rating, body, created_at, updated_at) values
  ('00000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-0000000000a3', 4, null, '2027-01-10T19:00:00Z', '2027-01-12T19:00:00Z'),
  ('00000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-0000000000a1', 2, 'Nije za mene.', '2027-01-05T19:00:00Z', '2027-01-11T19:00:00Z');
alter table public.reviews enable trigger reviews_touch;

set local role authenticated;
select pg_temp.sign_in('1');
select is(
  (select array_agg(format('%s %s %s +%s', username, kind, slug, more) order by at desc)
   from public.friends_feed() where at >= '2027-01-01'),
  array['marko_sf reviewed feed-1 +0', 'ana.cita rated feed-3 +0', 'ana.cita added feed-2 +1'],
  'one line per friend, kind and day; a book rated the same day is not also listed as added');
select is(
  (select at from public.friends_feed() where slug = 'feed-1' and kind = 'reviewed'),
  '2027-01-11T19:00:00Z'::timestamptz, 'a written review counts by its last change');
select is(
  (select at from public.friends_feed() where slug = 'feed-3'),
  '2027-01-10T19:00:00Z'::timestamptz, 'a rating counts by when it was given');
select is(
  (select rating from public.friends_feed() where slug = 'feed-3'), 4, 'the line carries the rating');
select is(
  (select array_agg(distinct username order by username) from public.friends_feed()),
  array['ana.cita', 'marko_sf'], 'only friends: no strangers, no open requests, not the reader');
select is(
  (select array_agg(at) from public.friends_feed()),
  (select array_agg(at order by at desc) from public.friends_feed()),
  'the newest news first');
select ok(
  exists (select 1 from public.friends_feed() where kind = 'wants' and username = 'ana.cita'),
  'a book put on the wishlist is news too');
select pg_temp.sign_in('5');
select is_empty('select * from public.friends_feed()', 'a request that was not accepted shows nothing');
select pg_temp.sign_in('6');
select is_empty('select * from public.friends_feed()', 'a reader without friends has no news');
select is_empty('select * from public.friends_books()', 'and no friends'' books');

-- ---------------------------------------------------------------------------
-- friends_books()
-- ---------------------------------------------------------------------------
select pg_temp.sign_in('1');
select is(
  (select count(*)::int from public.friends_books()),
  (select count(distinct book_id)::int from public.user_books
   where status = 'owned' and user_id in (
     '00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000003')),
  'every book a friend owns, once');
select is(
  (select id from public.friends_books() limit 1),
  '10000000-0000-4000-8000-0000000000a3'::uuid, 'the newest on a shelf first');
select is_empty(
  $$ select * from public.friends_books() f
     where not exists (
       select 1 from public.books b
       where b.id = f.id and b.title = f.title and b.authors = f.authors) $$,
  'with its title and authors, for the wall''s drawn covers');

-- ---------------------------------------------------------------------------
-- wished_offers()
-- ---------------------------------------------------------------------------
reset role;
delete from public.user_books where user_id = '00000000-0000-4000-8000-000000000006';
update public.user_books set available_for_trade = false;
insert into public.user_books (user_id, book_id, status) values
  ('00000000-0000-4000-8000-000000000006', '10000000-0000-4000-8000-0000000000a1', 'wishlist'),
  ('00000000-0000-4000-8000-000000000006', '10000000-0000-4000-8000-0000000000a2', 'wishlist'),
  ('00000000-0000-4000-8000-000000000006', '10000000-0000-4000-8000-0000000000a3', 'owned');
update public.user_books set available_for_trade = true, condition = 'used'
  where status = 'owned' and book_id in (
    '10000000-0000-4000-8000-0000000000a1', '10000000-0000-4000-8000-0000000000a3');
set local role authenticated;
select pg_temp.sign_in('6');
select is(
  (select array_agg(format('%s +%s', slug, other_owners)) from public.wished_offers()),
  array['feed-1 +1'], 'only wished books that somebody offers, each once');
select is(
  (select open_initiator from public.wished_offers()), null, 'no open request yet');
insert into public.trade_requests (requester_id, owner_id, book_id, gift) values
  ('00000000-0000-4000-8000-000000000006', '00000000-0000-4000-8000-000000000004',
   '10000000-0000-4000-8000-0000000000a1', true);
select is(
  (select row(owner_username, open_initiator)::text from public.wished_offers()),
  (select format('(%s,requester)', username) from public.profiles
   where id = '00000000-0000-4000-8000-000000000004'),
  'the owner the reader already asked comes first');
insert into public.blocks (blocker_id, blocked_id) values
  ('00000000-0000-4000-8000-000000000006', '00000000-0000-4000-8000-000000000004');
select is(
  (select row(owner_username, other_owners, open_initiator)::text from public.wished_offers()),
  '(ana.cita,0,)', 'a blocked reader''s offer is left out');
select pg_temp.sign_in('4');
select is_empty('select * from public.wished_offers() where slug = ''feed-1''',
  'an owner who wishes for nothing gets no offers');

-- ---------------------------------------------------------------------------
-- similar_books()
-- ---------------------------------------------------------------------------
reset role;
insert into public.books (id, slug, title, authors, genres) values
  ('10000000-0000-4000-8000-0000000000b1', 'sim-src', 'Source', '{"Same Author","Other"}', '{science_fiction,poetry}'),
  ('10000000-0000-4000-8000-0000000000b2', 'sim-author', 'By the same author', '{"Same Author"}', '{drama}'),
  ('10000000-0000-4000-8000-0000000000b3', 'sim-rare', 'Shares the rare genre', '{"Z"}', '{poetry}'),
  ('10000000-0000-4000-8000-0000000000b4', 'sim-unlisted', 'Nobody keeps it', '{"Same Author"}', '{poetry}'),
  ('10000000-0000-4000-8000-0000000000b5', 'sim-none', 'Nothing in common', '{"Y"}', '{self_help}');
insert into public.user_books (user_id, book_id, status)
  select '00000000-0000-4000-8000-000000000005', id, 'owned' from public.books
  where slug in ('sim-src', 'sim-author', 'sim-rare', 'sim-none');
set local role anon;
select is(
  (select array_agg(slug) from (
    select slug from public.similar_books('10000000-0000-4000-8000-0000000000b1') limit 2) s),
  array['sim-author', 'sim-rare'],
  'the same author first, then the rarer shared genre before the common one');
select ok(
  not exists (
    select 1 from public.similar_books('10000000-0000-4000-8000-0000000000b1')
    where slug in ('sim-src', 'sim-unlisted', 'sim-none')),
  'never the book itself, a book nobody keeps or one with nothing in common');
select ok(
  exists (select 1 from public.similar_books('10000000-0000-4000-8000-0000000000b1') where slug = 'dune'),
  'common genres follow');
select cmp_ok(
  (select count(*)::int from public.similar_books('10000000-0000-4000-8000-0000000000b1')),
  '<=', 24, 'at most 24 books');
select is_empty(
  $$ select * from public.similar_books('10000000-0000-4000-8000-0000000000ff') $$,
  'an unknown book has nothing similar');

-- ---------------------------------------------------------------------------
-- shelf_previews() and site_totals
-- ---------------------------------------------------------------------------
select is(
  (select array_agg(distinct n) from (
    select count(*)::int as n from public.shelf_previews(array[
      '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002']::uuid[], 2)
    group by reader_id) s),
  array[2], 'as many books of each reader as asked for');
select is(
  (select array_agg(p.id) from public.shelf_previews(
    array['00000000-0000-4000-8000-000000000001']::uuid[], 40) p),
  (select array_agg(book_id order by created_at desc, book_id) from public.user_books
   where user_id = '00000000-0000-4000-8000-000000000001' and status = 'owned'),
  'the books the reader owns, the newest first');
select is(
  (select count(*)::int from public.shelf_previews(array[
    '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001']::uuid[], 1)),
  1, 'a reader named twice is listed once');
select is(
  (select trade_count from public.site_totals),
  (select count(*)::int from public.user_books where available_for_trade),
  'site_totals counts the copies offered for trade');

select * from finish();
rollback;
