-- Phase 5: the catalogue is filled by the lookup-book Edge Function.
--  * genres come from a fixed, general list of 21 ids; sub-genres map onto their parent (the function maps Open Library / Google Books subjects onto it;
--    the app shows translated names). Keep in sync with supabase/functions/lookup-book/genres.ts
--    and src/app/core/books/genre-ids.ts.
--  * one row per external record, so importing the same edition twice returns the existing book.
--  * genre_counts feeds the genre tabs of the catalogue (and later the statistics page).

-- the fixed genre list, as an immutable function so the check constraint and tests share it
create function public.book_genres()
returns text[]
language sql
immutable
parallel safe
set search_path = ''
as $$
  select array[
    'fiction', 'classics', 'science_fiction', 'fantasy', 'crime', 'horror', 'romance',
    'adventure', 'historical_fiction', 'drama', 'poetry', 'humor', 'children', 'young_adult',
    'non_fiction', 'history', 'biography', 'philosophy', 'science', 'psychology', 'self_help'
  ]::text[]
$$;

comment on function public.book_genres() is 'The fixed list of genre ids a book may carry.';

-- rows written before the list existed keep only the genres that are on it
update public.books
set genres = array(select g from unnest(genres) as g where g = any (public.book_genres()))
where not genres <@ public.book_genres();

alter table public.books
  add constraint books_genres_known check (genres <@ public.book_genres()),
  add constraint books_genres_count check (cardinality(genres) <= 3),
  add constraint books_external_id_length check (char_length(external_id) <= 40),
  add constraint books_publisher_length check (char_length(publisher) <= 200),
  add constraint books_cover_url_https check (cover_url ~ '^https://');

create unique index books_external_record_key on public.books (external_source, external_id)
  where external_id is not null;

-- books per genre; security_invoker keeps the caller's rights (books are public anyway)
create view public.genre_counts
with (security_invoker = true)
as
select g.genre, count(*)::int as book_count
from public.books b
cross join lateral unnest(b.genres) as g(genre)
group by g.genre;

comment on view public.genre_counts is 'Number of catalogue books per genre id.';

revoke all on public.genre_counts from anon, authenticated;
grant select on public.genre_counts to anon, authenticated;

-- book_cards: what a cover in a list needs (catalogue grid, later search and statistics),
-- with the counts from book_stats, so a list can filter by genre and sort by popularity
create view public.book_cards
with (security_invoker = true)
as
select
  b.id,
  b.slug,
  b.title,
  b.authors,
  b.cover_url,
  b.genres,
  b.published_year,
  b.created_at,
  s.owner_count,
  s.wishlist_count,
  s.review_count,
  s.avg_rating
from public.books b
join public.book_stats s on s.book_id = b.id;

comment on view public.book_cards is 'Catalogue list entries: book basics with owner and rating counts.';

revoke all on public.book_cards from anon, authenticated;
grant select on public.book_cards to anon, authenticated;
