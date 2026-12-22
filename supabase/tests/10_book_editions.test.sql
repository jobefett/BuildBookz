-- Improvements group 3: the match key of a story (title + first author, book_works), and a
-- catalogue that lists only books someone has (catalogue_listed, drawn_covers). Editions: 16_editions.
-- Every seeded book is on a shelf; the tests add their own unused book.
begin;
select plan(18);

-- ---------------------------------------------------------------------------
-- book_match_key(): the same examples as matchKey() in lookup-book/normalize.test.ts
-- ---------------------------------------------------------------------------
select is(public.book_match_key('Na Drini ćuprija', 'Ivo Andrić'), 'na drini cuprija|ivo andric',
  'the key drops accents and case');
select is(public.book_match_key('Derviš i smrt', 'Meša Selimović'), 'dervis i smrt|mesa selimovic',
  'the key handles š, ć');
select is(public.book_match_key('Đavoli: roman', 'Đorđe X'), 'davoli|dorde x',
  'the key drops the subtitle and maps đ to d');
select is(public.book_match_key('Dune: Deluxe Edition', 'Frank  Herbert'), 'dune|frank herbert',
  'the key collapses spaces');
select is(public.book_match_key('Ender''s Game', null), 'ender s game|',
  'punctuation becomes a space and a missing author is empty');
select is((select match_key from public.books where slug = 'drina'), 'na drini cuprija|ivo andric',
  'books keep the key of their title and first author');

-- ---------------------------------------------------------------------------
-- work_id
-- ---------------------------------------------------------------------------
select throws_ok(
  $$ insert into public.books (slug, title, work_id) values ('bad-work', 'Bad work', 'OL1M') $$,
  '23514', null, 'work_id must be an Open Library work id');
insert into public.books (slug, title, authors, genres, work_id)
  values ('unused-poems', 'Unused poems', array['Nobody'], array['poetry'], 'OL424242W');
select throws_ok(
  $$ insert into public.books (slug, title, external_source, external_id)
     select 'same-record', 'Same record', external_source, 'OL1M' from public.books
     where slug in ('dune', 'drina') $$,
  '23505', null, 'one catalogue row per outside record');

-- ---------------------------------------------------------------------------
-- match_books(): service role only
-- ---------------------------------------------------------------------------
select ok(
  has_function_privilege('service_role', 'public.match_books(jsonb)', 'execute')
  and not has_function_privilege('anon', 'public.match_books(jsonb)', 'execute')
  and not has_function_privilege('authenticated', 'public.match_books(jsonb)', 'execute'),
  'only the service role can call match_books()');
select is(
  (select array_agg(slug) from public.match_books(
    '[{"title": "Na Drini ćuprija: roman", "author": "Ivo Andric"}, {"title": "Nope", "author": null}]')),
  array['drina'],
  'match_books() finds the stored book by title and first author');
select is((select count(*)::int from public.match_books(null)), 0, 'match_books(null) finds nothing');

-- ---------------------------------------------------------------------------
-- listed catalogue
-- ---------------------------------------------------------------------------
select is((select listed from public.book_cards where slug = 'unused-poems'), false,
  'a book nobody has is not listed');
select is((select count(*)::int from public.book_cards where not listed), 1,
  'every seeded book is listed');
select is((select book_count from public.site_totals),
  (select count(*)::int from public.books) - 1,
  'site_totals counts only listed books');
select is((select coalesce(sum(book_count), 0)::int from public.genre_counts where genre = 'poetry'),
  (select count(*)::int from public.books where 'poetry' = any(genres)) - 1,
  'genre_counts counts only listed books');

-- a wish does not list the book, a copy does
insert into public.user_books (user_id, book_id, status)
  select '00000000-0000-4000-8000-000000000001', id, 'wishlist'
  from public.books where slug = 'unused-poems';
select is((select listed from public.book_cards where slug = 'unused-poems'), false,
  'a book somebody only wishes for is not listed');
update public.user_books set status = 'owned'
  where book_id = (select id from public.books where slug = 'unused-poems');
select is((select listed from public.book_cards where slug = 'unused-poems'), true,
  'a book is listed as soon as somebody has it');

-- clients read the new column
set local role anon;
select is((select count(*)::int from public.book_cards where listed), 18,
  'guests can read listed');
reset role;

select * from finish();
rollback;
