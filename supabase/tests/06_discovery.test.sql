-- Search and discovery from phase 7: reader_cards, shelf_entries, site_totals, similar_readers().
begin;
select plan(22);

-- reader_cards: readers with a username, their counts and the accent-free search text
set local role anon;
select is(
  (select count(*)::int from public.reader_cards), 6,
  'a guest reads reader_cards (every seeded reader)');
select is(
  (select array[book_count, owned_count, wishlist_count, read_count, trade_count, review_count]
   from public.reader_cards where username = 'boban'),
  (select array[
     (select count(*)::int from public.user_books where user_id = '00000000-0000-4000-8000-000000000001'),
     (select count(*)::int from public.user_books where user_id = '00000000-0000-4000-8000-000000000001' and status = 'owned'),
     (select count(*)::int from public.user_books where user_id = '00000000-0000-4000-8000-000000000001' and status = 'wishlist'),
     (select count(*)::int from public.user_books where user_id = '00000000-0000-4000-8000-000000000001' and read),
     (select count(*)::int from public.user_books where user_id = '00000000-0000-4000-8000-000000000001' and available_for_trade),
     (select count(*)::int from public.reviews where user_id = '00000000-0000-4000-8000-000000000001' and body is not null)
   ]),
  'reader_cards counts shelf entries by kind and written reviews only');
select is(
  (select search_text from public.reader_cards where username = 'jelena'),
  'jelena jelena markovic nis',
  'search_text is the username, name and city, lowercase and without accents');
select is(
  (select city_key from public.reader_cards where username = 'ana.cita'), 'novi sad',
  'city_key is the city lowercase and without accents');
select set_eq(
  $$ select username from public.reader_cards
     where search_text like '%novi%' and search_text like '%sad%' $$,
  array['ana.cita', 'milica'],
  'every word of a reader search must match');
reset role;

-- a reader without a username is not listed
insert into auth.users (id, aud, role, email, raw_user_meta_data)
values ('00000000-0000-4000-8000-0000000000aa', 'authenticated', 'authenticated', 'nousername@example.test', '{}');
select is(
  (select count(*)::int from public.reader_cards where id = '00000000-0000-4000-8000-0000000000aa'), 0,
  'readers without a username are not in reader_cards');

-- shelf_entries: one row per shelf entry, with the owner's own rating
set local role anon;
select is(
  (select count(*)::int from public.shelf_entries), (select count(*)::int from public.user_books),
  'shelf_entries has one row per shelf entry');
select is(
  (select rating from public.shelf_entries
   where user_id = '00000000-0000-4000-8000-000000000001' and slug = 'dune'),
  (select rating from public.reviews
   where user_id = '00000000-0000-4000-8000-000000000001' and book_id = '10000000-0000-4000-8000-000000000001'),
  'shelf_entries carries the owner''s own rating');
select ok(
  (select bool_and(rating is null) from public.shelf_entries se
   where not exists (select 1 from public.reviews r where r.user_id = se.user_id and r.book_id = se.book_id)),
  'unrated shelf entries have no rating');
select is(
  (select count(*)::int from public.book_cards where search_vector @@ to_tsquery('simple', 'drini:*')), 1,
  'book_cards can be searched through search_vector');

-- site_totals
select is(
  (select array[book_count, reader_count, owned_count, rating_count, review_count] from public.site_totals),
  array[
    (select count(*)::int from public.books),
    6,
    (select count(*)::int from public.user_books where status = 'owned'),
    (select count(*)::int from public.reviews),
    (select count(*)::int from public.reviews where body is not null)
  ],
  'site_totals counts books, readers with a username, owned copies, ratings and written reviews');
reset role;

-- read-only for clients
select ok(
  not has_table_privilege('anon', 'public.reader_cards', 'insert, update, delete')
  and not has_table_privilege('authenticated', 'public.reader_cards', 'insert, update, delete')
  and not has_table_privilege('authenticated', 'public.shelf_entries', 'insert, update, delete')
  and not has_table_privilege('authenticated', 'public.site_totals', 'insert, update, delete'),
  'clients have no write privilege on the new views');
select ok(
  not has_table_privilege('service_role', 'public.reader_cards', 'select'),
  'service_role gets nothing it does not need');

-- similar_readers(): guests may not call it, a reader sees their matches
select ok(
  not has_function_privilege('anon', 'public.similar_readers()', 'execute'),
  'guests cannot call similar_readers()');
select ok(
  has_function_privilege('authenticated', 'public.similar_readers()', 'execute'),
  'signed-in readers can call similar_readers()');

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select ok(
  not exists (select 1 from public.similar_readers() where username = 'boban'),
  'a reader is never similar to themselves');
select ok(
  (select bool_and(shared_count >= 1 and match between 0 and 100) from public.similar_readers()),
  'only readers with a shared book, with a match between 0 and 100');
select is(
  (select shared_count from public.similar_readers() where username = 'marko_sf'),
  (select count(*)::int from public.user_books a
   join public.user_books b on b.book_id = a.book_id
   where a.user_id = '00000000-0000-4000-8000-000000000001'
     and b.user_id = '00000000-0000-4000-8000-000000000003'),
  'shared_count counts the books on both shelves');
select is(
  (select username from public.similar_readers() limit 1), 'marko_sf',
  'the best match comes first');
reset role;

-- the score: identical shelves and ratings give confidence * 1
insert into auth.users (id, aud, role, email, raw_user_meta_data)
values
  ('00000000-0000-4000-8000-0000000000b1', 'authenticated', 'authenticated', 'twin1@example.test', '{"username":"twin_one"}'),
  ('00000000-0000-4000-8000-0000000000b2', 'authenticated', 'authenticated', 'twin2@example.test', '{"username":"twin_two"}');
insert into public.user_books (user_id, book_id, status) values
  ('00000000-0000-4000-8000-0000000000b1', '10000000-0000-4000-8000-000000000013', 'owned'),
  ('00000000-0000-4000-8000-0000000000b2', '10000000-0000-4000-8000-000000000013', 'owned');
insert into public.reviews (user_id, book_id, rating) values
  ('00000000-0000-4000-8000-0000000000b1', '10000000-0000-4000-8000-000000000013', 5),
  ('00000000-0000-4000-8000-0000000000b2', '10000000-0000-4000-8000-000000000013', 1);

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000000b1","role":"authenticated"}', true);
-- one shared book of a one-book shelf: shelf 1, confidence 1/4; ratings 5 and 1: agreement 0
select is(
  (select match from public.similar_readers() where username = 'twin_two'), 15,
  'match = 100 * confidence * (0.6 * shelf + 0.4 * agreement)');
reset role;

set local role anon;
select is(
  (select count(*)::int from public.shelf_entries where user_id = '00000000-0000-4000-8000-0000000000b1'), 1,
  'a guest reads any reader''s shelf entries');
select throws_ok(
  $$ select * from public.similar_readers() $$,
  '42501', null, 'a guest calling similar_readers() is refused');
reset role;

select * from finish();
rollback;
