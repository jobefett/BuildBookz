-- Redesign, step 5: the genres on the statistics page, each a shelf with its books.
begin;
select plan(8);

select ok(
  has_function_privilege('anon', 'public.genre_shelves(int)', 'execute')
  and has_function_privilege('authenticated', 'public.genre_shelves(int)', 'execute'),
  'statistics are public');
select ok(
  not has_function_privilege('service_role', 'public.genre_shelves(int)', 'execute'),
  'the service role does not need them');
select ok(
  not (select prosecdef from pg_proc where oid = 'public.genre_shelves(int)'::regprocedure),
  'it runs with the caller''s own rights');

set local role anon;
select results_eq(
  $$ select distinct genre, book_count from public.genre_shelves(60) order by 1 $$,
  $$ select genre, book_count from public.genre_counts order by 1 $$,
  'it counts the same books as the catalogue''s genre filter');
select is(
  (select count(*)::int from public.genre_shelves(60)),
  (select sum(book_count)::int from public.genre_counts),
  'every book stands on the shelf of each of its genres while they all fit');
select is(
  (select count(*)::int from (
     select genre, owner_count, lag(owner_count) over (partition by genre order by n) as before
     from (select row_number() over () as n, s.genre, c.owner_count
           from public.genre_shelves(60) s join public.book_cards c on c.id = s.id) x) y
   where before < owner_count),
  0, 'the most owned books come first');
reset role;

-- forty crime books: more than the six that fit
insert into public.books (id, slug, title, authors, genres)
select format('10000000-0000-4000-8000-0000000001%s', lpad(i::text, 2, '0'))::uuid,
  'crime-' || i, 'Crime ' || i, '{"A Crime"}', '{crime}'
from generate_series(1, 40) i;
insert into public.user_books (user_id, book_id, status)
select '00000000-0000-4000-8000-000000000006', id, 'owned' from public.books where slug like 'crime-%';

select results_eq(
  $$ select distinct book_count, count(*) over ()::int from public.genre_shelves(6) where genre = 'crime' $$,
  $$ select book_count, 6 from public.genre_counts where genre = 'crime' $$,
  'the largest genre fills the shelf and keeps its real number');
select is(
  (select count(*)::int from public.genre_counts g
   where (select count(*) from public.genre_shelves(6) s where s.genre = g.genre)
     <> greatest(1, round(g.book_count * 6.0 / (select max(book_count) from public.genre_counts)))),
  0, 'the others get books in proportion, at least one');

select * from finish();
rollback;
