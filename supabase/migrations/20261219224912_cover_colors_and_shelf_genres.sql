-- Redesign, step 2 (books): what the three ways to show books need from the database.
--  * books.cover_c1 / cover_c2: the cover's main and accent colour, worked out by lookup-book
--    when a book is stored (colors.ts) and here once for the books stored before. Null when the
--    image could not be read; the app then picks a pair by the book's id.
--  * book_cards, shelf_entries and recommended_books() also return the colours, the number of
--    pages (a book's thickness) and, where missing, the genres.
--  * shelf_genre_counts: how many books of each genre a reader has in every part of the shelf
--    (the genre filter of the library and of profiles; those lists are paged).

alter table public.books
  add column cover_c1 text
    constraint books_cover_c1_format check (cover_c1 ~ '^#[0-9a-f]{6}$'),
  add column cover_c2 text
    constraint books_cover_c2_format check (cover_c2 ~ '^#[0-9a-f]{6}$'),
  add constraint books_cover_colors_both check ((cover_c1 is null) = (cover_c2 is null));

comment on column public.books.cover_c1 is 'The cover''s main colour (#rrggbb), or null.';
comment on column public.books.cover_c2 is 'The cover''s accent colour (#rrggbb), or null.';

-- ---------------------------------------------------------------------------
-- views
-- ---------------------------------------------------------------------------

create or replace view public.book_cards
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
  s.avg_rating,
  b.isbn13,
  b.search_vector,
  (s.owner_count + s.wishlist_count + s.review_count) > 0 as listed,
  b.pages,
  b.cover_c1,
  b.cover_c2
from public.books b
join public.book_stats s on s.book_id = b.id;

-- author_key: the first author's last word, for sorting by author
create or replace view public.shelf_entries
with (security_invoker = true)
as
select
  ub.user_id,
  ub.book_id,
  ub.status,
  ub.read,
  ub.available_for_trade,
  ub.created_at,
  r.rating,
  b.slug,
  b.title,
  b.authors,
  b.cover_url,
  b.search_vector,
  b.genres,
  b.pages,
  b.cover_c1,
  b.cover_c2,
  lower(public.immutable_unaccent(
    regexp_replace(coalesce(b.authors[1], ''), '^.*\s', '')
  )) as author_key
from public.user_books ub
join public.books b on b.id = ub.book_id
left join public.reviews r on r.user_id = ub.user_id and r.book_id = ub.book_id;

create view public.shelf_genre_counts
with (security_invoker = true)
as
select
  ub.user_id,
  g.genre,
  (count(*) filter (where ub.status = 'owned'))::int as owned_count,
  (count(*) filter (where ub.read))::int as read_count,
  (count(*) filter (where ub.status = 'wishlist'))::int as wish_count,
  (count(*) filter (where ub.available_for_trade))::int as trade_count
from public.user_books ub
join public.books b on b.id = ub.book_id
cross join lateral unnest(b.genres) as g(genre)
group by ub.user_id, g.genre;

comment on view public.shelf_genre_counts is
  'Books per genre id in each part of a reader''s shelf: owned, read, wished for, offered for trade.';

-- ---------------------------------------------------------------------------
-- recommended_books(): the same books and score as before, with more about each book.
-- A function's result columns cannot be changed, so it is dropped and created again.
-- ---------------------------------------------------------------------------

drop function public.recommended_books();

create function public.recommended_books()
returns table (
  id uuid,
  slug text,
  title text,
  authors text[],
  cover_url text,
  genres text[],
  pages int,
  cover_c1 text,
  cover_c2 text,
  owner_count int,
  avg_rating numeric,
  score int,
  recommender_count int
)
language sql
stable
security invoker
set search_path = ''
as $$
  with peers as (
    select s.id, s.match
    from public.similar_readers() s
    where s.match > 0
    order by s.match desc, s.shared_count desc, s.username
    limit 20
  ),
  liked as (
    select
      r.book_id,
      sum(p.match * (r.rating - 3))::int as score,
      count(*)::int as recommender_count
    from public.reviews r
    join peers p on p.id = r.user_id
    where r.rating >= 4
      and not exists (
        select 1 from public.user_books ub
        where ub.user_id = auth.uid() and ub.book_id = r.book_id
      )
      and not exists (
        select 1 from public.reviews mine
        where mine.user_id = auth.uid() and mine.book_id = r.book_id
      )
    group by r.book_id
  )
  select
    c.id,
    c.slug,
    c.title,
    c.authors,
    c.cover_url,
    c.genres,
    c.pages,
    c.cover_c1,
    c.cover_c2,
    c.owner_count::int,
    c.avg_rating::numeric,
    l.score,
    l.recommender_count
  from liked l
  join public.book_cards c on c.id = l.book_id
  order by l.score desc, l.recommender_count desc, c.title, c.id;
$$;

comment on function public.recommended_books() is
  'Books the signed-in reader''s similar readers rated 4 or 5, not on the reader''s shelf, best first.';

-- ---------------------------------------------------------------------------
-- privileges
-- ---------------------------------------------------------------------------

revoke all on public.book_cards, public.shelf_entries, public.shelf_genre_counts
  from anon, authenticated, service_role;
grant select on public.book_cards, public.shelf_entries, public.shelf_genre_counts
  to anon, authenticated;

revoke all on function public.recommended_books() from public, anon, authenticated, service_role;
grant execute on function public.recommended_books() to authenticated;

-- ---------------------------------------------------------------------------
-- data: the colours of every book stored so far (production only), read from the cover images
-- on 2026-12-19
-- ---------------------------------------------------------------------------

update public.books b
set cover_c1 = c.c1, cover_c2 = c.c2
from (values
  ('OL1082848M', '#ece9e2', '#3a3a3a'),
  ('OL10936446M', '#201211', '#dd584b'),
  ('OL1278016M', '#2a1a10', '#e08a2a'),
  ('OL1428297M', '#1c1a1d', '#79a85a'),
  ('OL17569603M', '#1d2230', '#c9a94a'),
  ('OL20514437M', '#6e655c', '#cbb994'),
  ('OL22859843M', '#8a3d22', '#e07a3c'),
  ('OL2409051M', '#3a3433', '#8fb0d0'),
  ('OL24961127M', '#2b2420', '#f0c9a8'),
  ('OL24975267M', '#2a1f1a', '#c0652f'),
  ('OL27080811M', '#2858a8', '#e0543f'),
  ('OL27305728M', '#5a1a17', '#d4532f'),
  ('OL28655062M', '#065477', '#7fb2cc'),
  ('OL28806700M', '#12233a', '#5fa8d8'),
  ('OL32838419M', '#0658f2', '#f2d43a'),
  ('OL33003710M', '#e5ddcc', '#5b5247'),
  ('OL35664902M', '#ced6ea', '#326897'),
  ('OL47807138M', '#263127', '#ac2507'),
  ('OL48061884M', '#162b4d', '#e2783a'),
  ('OL51566464M', '#d9c7a8', '#4b5a26'),
  ('OL58688990M', '#2a2520', '#e0a030'),
  ('OL660298M', '#3a2a1c', '#c47a2c'),
  ('OL7500941M', '#3b2a1a', '#c8873e'),
  ('OL7525229M', '#22261a', '#b0582e'),
  ('OL7537704M', '#514a6b', '#d6a24a'),
  ('OL9513110M', '#121523', '#d4500f')
) as c(external_id, c1, c2)
where b.external_source = 'openlibrary'
  and b.external_id = c.external_id
  and b.cover_c1 is null;
