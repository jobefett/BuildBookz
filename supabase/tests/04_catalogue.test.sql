-- Catalogue rules from phase 5: fixed genres, one row per external record, genre_counts view.
begin;
select plan(18);

-- genres come from the fixed list, at most three
select throws_ok(
  $$ insert into public.books (slug, title, genres) values ('bad-genre', 'Bad genre', array['naučna fantastika']) $$,
  '23514', null, 'a genre outside the fixed list is rejected');
select throws_ok(
  $$ insert into public.books (slug, title, genres)
     values ('too-many', 'Too many', array['fiction', 'classics', 'fantasy', 'horror']) $$,
  '23514', null, 'more than three genres are rejected');
select lives_ok(
  $$ insert into public.books (slug, title, genres) values ('good-genre', 'Good genre', array['fantasy', 'classics']) $$,
  'genres from the fixed list are accepted');

-- covers only over https (no mixed content, no javascript: or data: URLs)
select throws_ok(
  $$ insert into public.books (slug, title, cover_url) values ('http-cover', 'Http cover', 'http://example.test/a.jpg') $$,
  '23514', null, 'a cover URL without https is rejected');

-- the same external record cannot be imported twice
insert into public.books (slug, title, external_source, external_id)
values ('ol-first', 'First', 'openlibrary', 'OL1M');
select throws_ok(
  $$ insert into public.books (slug, title, external_source, external_id) values ('ol-second', 'Second', 'openlibrary', 'OL1M') $$,
  '23505', null, 'one row per external record');
select lives_ok(
  $$ insert into public.books (slug, title, external_source, external_id) values ('gb-same-id', 'Other source', 'googlebooks', 'OL1M') $$,
  'the same id from another source is a different record');
select lives_ok(
  $$ insert into public.books (slug, title) values ('manual-a', 'Manual A'), ('manual-b', 'Manual B') $$,
  'books without an external id do not collide');

-- genre_counts: public, read-only, counts every genre
select is(
  (select book_count from public.genre_counts where genre = 'science_fiction'),
  8, 'genre_counts counts the seeded science fiction books');

set local role anon;
select is(
  (select count(*)::int from public.genre_counts where genre = 'fantasy'),
  1, 'a guest reads genre_counts');
reset role;
select ok(
  not has_table_privilege('anon', 'public.genre_counts', 'insert, update, delete')
  and not has_table_privilege('authenticated', 'public.genre_counts', 'insert, update, delete'),
  'clients have no write privilege on genre_counts');

-- book_cards: one entry per book with the counts of book_stats
select is(
  (select count(*)::int from public.book_cards), (select count(*)::int from public.books),
  'book_cards has one entry per book');
select is(
  (select owner_count from public.book_cards where slug = 'dune'), 3,
  'book_cards carries the owner count');

select ok(
  public.book_genres() @> array['fiction', 'science_fiction', 'children', 'non_fiction']::text[]
    and not 'dystopia' = any (public.book_genres()),
  'book_genres() lists the genre ids the app uses (sub-genres such as dystopia are not on it)');

-- service_role (lookup-book) reads and inserts books, nothing more (the cloud grants nothing by default)
select ok(has_table_privilege('service_role', 'public.books', 'select')
  and has_table_privilege('service_role', 'public.books', 'insert'),
  'service_role can read and insert books');
select ok(not has_table_privilege('service_role', 'public.books', 'update')
  and not has_table_privilege('service_role', 'public.books', 'delete'),
  'service_role cannot change or delete books');
select ok(not has_table_privilege('service_role', 'public.profiles', 'select')
  and not has_table_privilege('service_role', 'public.user_books', 'insert'),
  'service_role has no privileges on reader tables');

-- new tables start without API privileges, as on the cloud project
create table public.tap_default_privileges (id int);
select ok(not has_table_privilege('anon', 'public.tap_default_privileges', 'select')
  and not has_table_privilege('authenticated', 'public.tap_default_privileges', 'insert'),
  'new tables give clients nothing by default');
select ok(not has_table_privilege('service_role', 'public.tap_default_privileges', 'select'),
  'new tables give service_role nothing by default');

select * from finish();
rollback;
