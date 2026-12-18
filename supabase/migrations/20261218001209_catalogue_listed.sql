-- Improvements group 3, item 1: the catalogue lists only books someone keeps.
--  * book_cards.listed: someone owns it, wants it or rated it. "Add a book" stores a chosen book
--    before anyone shelves it (the book page needs a row), so a book can be in the database
--    without being on any shelf; its page, search and the sitemap still find it.
--  * genre_counts and site_totals.book_count count only listed books, like the catalogue.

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
  (s.owner_count + s.wishlist_count + s.review_count) > 0 as listed
from public.books b
join public.book_stats s on s.book_id = b.id;

comment on view public.book_cards is
  'Catalogue list entries: book basics with owner and rating counts, searchable; listed = someone keeps it.';

create or replace view public.genre_counts
with (security_invoker = true)
as
select g.genre, count(*)::int as book_count
from public.book_cards c
cross join lateral unnest(c.genres) as g(genre)
where c.listed
group by g.genre;

comment on view public.genre_counts is 'Number of listed catalogue books per genre id.';

create or replace view public.site_totals
with (security_invoker = true)
as
select
  (select count(*) from public.book_cards where listed)::int as book_count,
  (select count(*) from public.profiles where username is not null)::int as reader_count,
  (select count(*) from public.user_books where status = 'owned')::int as owned_count,
  (select count(*) from public.reviews)::int as rating_count,
  (select count(*) from public.reviews where body is not null)::int as review_count;

comment on view public.site_totals is 'Catalogue-wide counts for the statistics page (listed books only).';

revoke all on public.book_cards, public.genre_counts, public.site_totals from anon, authenticated, service_role;
grant select on public.book_cards, public.genre_counts, public.site_totals to anon, authenticated;
