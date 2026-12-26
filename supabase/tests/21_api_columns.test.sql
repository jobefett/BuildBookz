-- Which columns of books and user_books the API answers with.
begin;
select plan(8);

select is(
  (select array_agg(c.column_name::text) from information_schema.columns c
   where c.table_schema = 'public' and c.table_name = 'books'
     and not has_column_privilege('anon', 'public.books', c.column_name, 'select')),
  array['added_by'], 'guests read every column of a book but who entered it');
select is(
  (select array_agg(c.column_name::text) from information_schema.columns c
   where c.table_schema = 'public' and c.table_name = 'books'
     and not has_column_privilege('authenticated', 'public.books', c.column_name, 'select')),
  array['added_by'], 'and so do signed-in readers');
select set_eq(
  $$ select c.column_name::text from information_schema.columns c, (values ('anon'), ('authenticated')) r(name)
     where c.table_schema = 'public' and c.table_name = 'user_books'
       and not has_column_privilege(r.name, 'public.user_books', c.column_name, 'select') $$,
  array['read', 'notes'], 'the unused columns of a shelf are not read');
select ok(
  not has_column_privilege('authenticated', 'public.user_books', 'read', 'insert, update')
  and not has_column_privilege('authenticated', 'public.user_books', 'notes', 'insert, update'),
  'nor written');
select ok(
  has_column_privilege('authenticated', 'public.user_books', 'condition', 'insert')
  and has_column_privilege('authenticated', 'public.user_books', 'condition', 'update')
  and has_column_privilege('authenticated', 'public.user_books', 'edition_chosen', 'update'),
  'a reader still describes their copy');

-- every list, as a guest: a view that names a column outside the grants fails here
set local role anon;
select lives_ok(
  $$ select * from public.book_cards, public.book_stats, public.genre_counts, public.site_totals limit 1 $$,
  'the catalogue');
select lives_ok(
  $$ select * from public.reader_cards, public.shelf_entries, public.shelf_genre_counts limit 1 $$,
  'the readers and their shelves');
select lives_ok($$ select * from public.trade_board, public.trade_board_counts limit 1 $$, 'the trades');

select * from finish();
rollback;
