-- Redesign, step 2: cover colours, the wider list views, shelf_genre_counts and
-- recommended_books() with more columns. Readers from the seed: Boban ...0001, Marko ...0003.
begin;
select plan(20);

-- ---------------------------------------------------------------------------
-- cover colours
-- ---------------------------------------------------------------------------
select throws_ok(
  $$ update public.books set cover_c1 = 'red', cover_c2 = '#ffffff' where slug = 'dune' $$,
  '23514', null, 'a cover colour must be #rrggbb');
select throws_ok(
  $$ update public.books set cover_c1 = '#FFFFFF', cover_c2 = '#ffffff' where slug = 'dune' $$,
  '23514', null, 'a cover colour is lower case');
select throws_ok(
  $$ update public.books set cover_c2 = null where slug = 'dune' $$,
  '23514', null, 'a book has both colours or none');
select ok(
  has_table_privilege('service_role', 'public.books', 'insert')
  and not has_column_privilege('anon', 'public.books', 'cover_c1', 'update')
  and not has_column_privilege('authenticated', 'public.books', 'cover_c1', 'update')
  and not has_column_privilege('authenticated', 'public.books', 'cover_c1', 'insert'),
  'only the service role stores cover colours');

select is(
  (select row(pages, cover_c1, cover_c2)::text from public.book_cards where slug = 'dune'),
  '(712,#3b2a1a,#c8873e)', 'book_cards carries pages and colours');
select is(
  (select cover_c1 from public.book_cards where slug = 'lefthand'), null,
  'a book without colours has null');

-- ---------------------------------------------------------------------------
-- shelf_entries
-- ---------------------------------------------------------------------------
select is(
  (select row(genres, pages, cover_c1, cover_c2)::text from public.shelf_entries
   where user_id = '00000000-0000-4000-8000-000000000001' and slug = 'dune'),
  '("{science_fiction,classics}",712,#3b2a1a,#c8873e)',
  'shelf_entries carries genres, pages and colours');
select is(
  (select array_agg(distinct author_key) from public.shelf_entries
   where slug in ('drina', 'lefthand', 'solitude')),
  array['andric', 'guin', 'marquez'],
  'author_key is the first author''s last word without accents');
insert into public.books (slug, title) values ('no-author', 'No author');
insert into public.user_books (user_id, book_id, status)
  select '00000000-0000-4000-8000-000000000001', id, 'owned' from public.books where slug = 'no-author';
select is(
  (select author_key from public.shelf_entries where slug = 'no-author'), '',
  'a book without authors has an empty author_key');

-- ---------------------------------------------------------------------------
-- shelf_genre_counts
-- ---------------------------------------------------------------------------
select is(
  (select count(*)::int from public.shelf_genre_counts c
   where (c.owned_count, c.read_count, c.wish_count, c.trade_count) is distinct from (
     select (
       count(*) filter (where e.status = 'owned')::int,
       count(*) filter (where e.read)::int,
       count(*) filter (where e.status = 'wishlist')::int,
       count(*) filter (where e.available_for_trade)::int)
     from public.shelf_entries e where e.user_id = c.user_id and c.genre = any(e.genres))),
  0, 'the counts match the shelf entries of every reader');
select cmp_ok(
  (select owned_count from public.shelf_genre_counts
   where user_id = '00000000-0000-4000-8000-000000000001' and genre = 'science_fiction'),
  '>', 0, 'Boban owns science fiction');
select is(
  (select count(*)::int from public.shelf_genre_counts
   where user_id = '00000000-0000-4000-8000-000000000001' and genre = 'poetry'),
  0, 'a genre the reader has no book of is not listed');
select is_empty(
  $$ select 1 from public.shelf_genre_counts where owned_count + wish_count = 0 $$,
  'every listed genre has at least one book');

set local role anon;
select cmp_ok((select count(*)::int from public.shelf_genre_counts), '>', 0,
  'guests can read the genre counts of a shelf');
select cmp_ok((select count(*)::int from public.shelf_entries where pages is not null), '>', 0,
  'guests can read the new shelf columns');
select throws_ok('select * from public.recommended_books()', '42501', null,
  'guests still cannot call recommended_books()');
reset role;
select ok(
  not has_table_privilege('service_role', 'public.shelf_genre_counts', 'select')
  and not has_table_privilege('authenticated', 'public.shelf_genre_counts', 'insert, update, delete'),
  'shelf_genre_counts is read-only and not granted to the service role');

-- ---------------------------------------------------------------------------
-- recommended_books(): the same books, now with genres, pages, colours and counts
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-4000-8000-000000000001", "role": "authenticated"}';
select cmp_ok((select count(*)::int from public.recommended_books()), '>', 0,
  'Boban gets recommendations');
select is_empty(
  $$ select r.slug from public.recommended_books() r
     join public.book_cards c on c.id = r.id
     where (r.genres, r.pages, r.cover_c1, r.owner_count, r.avg_rating::numeric)
       is distinct from (c.genres, c.pages, c.cover_c1, c.owner_count::int, c.avg_rating::numeric) $$,
  'recommended books carry the facts of book_cards');
select is_empty(
  $$ select 1 from public.recommended_books() r
     join public.user_books ub on ub.book_id = r.id
     where ub.user_id = '00000000-0000-4000-8000-000000000001' $$,
  'nothing from the reader''s own shelf is recommended');
reset role;

select * from finish();
rollback;
