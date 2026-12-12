-- Phase 7: search and discovery.
--
--  * book_cards gains isbn13 and search_vector, so search results and statistics are paged
--    lists of the same cards as the catalogue.
--  * shelf_entries: a reader's shelf with the book and their own rating ("My library", profile).
--  * reader_cards: readers who chose a username, with their counts and a search text
--    (name, username and city without accents) for the readers list and global search.
--  * site_totals: the numbers at the top of /stats.
--  * similar_readers(): the signed-in reader's best matches for "Similar taste".
--
-- All views are security_invoker (the caller's rights, so table RLS applies) and read-only.
-- Every grant is explicit (see 20261210020738_service_role_grants.sql).

-- ---------------------------------------------------------------------------
-- book_cards: same columns, two more at the end (create or replace only appends)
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
  b.search_vector
from public.books b
join public.book_stats s on s.book_id = b.id;

comment on view public.book_cards is 'Catalogue list entries: book basics with owner and rating counts, searchable.';

-- ---------------------------------------------------------------------------
-- shelf_entries: one row per user_books row, with the book and the owner's own rating
-- ---------------------------------------------------------------------------

create view public.shelf_entries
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
  b.search_vector
from public.user_books ub
join public.books b on b.id = ub.book_id
left join public.reviews r on r.user_id = ub.user_id and r.book_id = ub.book_id;

comment on view public.shelf_entries is 'A reader''s shelf rows with the book and the reader''s own rating.';

-- ---------------------------------------------------------------------------
-- reader_cards: readers with a username, their counts and a search text
-- ---------------------------------------------------------------------------

create function public.reader_search_text(username text, display_name text, city text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select public.immutable_unaccent(lower(
    coalesce(username, '') || ' ' || coalesce(display_name, '') || ' ' || coalesce(city, '')
  ));
$$;

comment on function public.reader_search_text(text, text, text) is
  'Lowercase, accent-free "username display name city" for reader search (trigram index).';

create index profiles_search_trgm on public.profiles
  using gin (public.reader_search_text(username, display_name, city) extensions.gin_trgm_ops);

create view public.reader_cards
with (security_invoker = true)
as
select
  p.id,
  p.username,
  p.display_name,
  p.city,
  p.avatar_url,
  p.created_at,
  coalesce(ub.book_count, 0) as book_count,
  coalesce(ub.owned_count, 0) as owned_count,
  coalesce(ub.wishlist_count, 0) as wishlist_count,
  coalesce(ub.read_count, 0) as read_count,
  coalesce(ub.trade_count, 0) as trade_count,
  coalesce(r.review_count, 0) as review_count,
  public.reader_search_text(p.username, p.display_name, p.city) as search_text,
  public.immutable_unaccent(lower(btrim(p.city))) as city_key
from public.profiles p
left join (
  select
    user_id,
    count(*)::int as book_count,
    count(*) filter (where status = 'owned')::int as owned_count,
    count(*) filter (where status = 'wishlist')::int as wishlist_count,
    count(*) filter (where read)::int as read_count,
    count(*) filter (where available_for_trade)::int as trade_count
  from public.user_books
  group by user_id
) ub on ub.user_id = p.id
left join (
  select user_id, count(*)::int as review_count
  from public.reviews
  where body is not null
  group by user_id
) r on r.user_id = p.id
where p.username is not null;

comment on view public.reader_cards is 'Readers with a username: shelf and written review counts, search text.';
comment on column public.reader_cards.review_count is 'Written reviews only (ratings without text are not counted).';
comment on column public.reader_cards.city_key is 'The city lowercase, trimmed and without accents ("from my city").';

-- ---------------------------------------------------------------------------
-- site_totals: one row of numbers for /stats
-- ---------------------------------------------------------------------------

create view public.site_totals
with (security_invoker = true)
as
select
  (select count(*) from public.books)::int as book_count,
  (select count(*) from public.profiles where username is not null)::int as reader_count,
  (select count(*) from public.user_books where status = 'owned')::int as owned_count,
  (select count(*) from public.reviews)::int as rating_count,
  (select count(*) from public.reviews where body is not null)::int as review_count;

comment on view public.site_totals is 'Catalogue-wide counts for the statistics page.';

-- ---------------------------------------------------------------------------
-- similar_readers(): readers whose shelves look most like the caller's
--
--   shelf      = shared books / the smaller of the two shelves (overlap coefficient)
--   agreement  = 1 - average rating difference / 4, over books both rated (null if none)
--   confidence = shared / (shared + 3): one shared book alone is not a strong match
--   match      = round(100 * confidence * (0.6 * shelf + 0.4 * agreement)), or without
--                agreement round(100 * confidence * shelf)
--
-- Only readers with at least one shared book (any status). Guests get no rows.
-- ---------------------------------------------------------------------------

create function public.similar_readers()
returns table (
  id uuid,
  username text,
  display_name text,
  city text,
  avatar_url text,
  shared_count int,
  match int
)
language sql
stable
security invoker
set search_path = ''
as $$
  with mine as (
    select ub.book_id from public.user_books ub where ub.user_id = auth.uid()
  ),
  shared as (
    select ub.user_id, count(*)::int as shared_count
    from public.user_books ub
    join mine on mine.book_id = ub.book_id
    where ub.user_id <> auth.uid()
    group by ub.user_id
  ),
  sizes as (
    select ub.user_id, count(*)::int as shelf_size
    from public.user_books ub
    where ub.user_id in (select s.user_id from shared s)
    group by ub.user_id
  ),
  taste as (
    select other.user_id, avg(abs(other.rating - me.rating))::numeric as diff
    from public.reviews other
    join public.reviews me on me.book_id = other.book_id and me.user_id = auth.uid()
    where other.user_id <> auth.uid()
    group by other.user_id
  ),
  scored as (
    select
      s.user_id,
      s.shared_count,
      s.shared_count::numeric / (s.shared_count + 3) as confidence,
      s.shared_count::numeric / least((select count(*) from mine), z.shelf_size) as shelf,
      1 - t.diff / 4 as agreement
    from shared s
    join sizes z on z.user_id = s.user_id
    left join taste t on t.user_id = s.user_id
  )
  select
    p.id,
    p.username,
    p.display_name,
    p.city,
    p.avatar_url,
    sc.shared_count,
    round(100 * sc.confidence * coalesce(0.6 * sc.shelf + 0.4 * sc.agreement, sc.shelf))::int
      as match
  from scored sc
  join public.profiles p on p.id = sc.user_id
  where p.username is not null
  order by match desc, sc.shared_count desc, p.username;
$$;

comment on function public.similar_readers() is
  'The signed-in reader''s matches: shared shelf books and rating agreement, best first.';

-- ---------------------------------------------------------------------------
-- privileges
-- ---------------------------------------------------------------------------

revoke all on public.shelf_entries, public.reader_cards, public.site_totals
  from anon, authenticated, service_role;
grant select on public.shelf_entries, public.reader_cards, public.site_totals
  to anon, authenticated;

-- functions are executable by PUBLIC by default
revoke all on function public.reader_search_text(text, text, text) from public, anon, authenticated, service_role;
grant execute on function public.reader_search_text(text, text, text) to anon, authenticated;

revoke all on function public.similar_readers() from public, anon, authenticated, service_role;
grant execute on function public.similar_readers() to authenticated;
