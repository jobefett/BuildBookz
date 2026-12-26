-- What the API answers is what the site shows:
--
--  * who entered an edition (books.added_by) is for the service role; a reader asks only whether
--    they may correct an edition (can_correct_edition);
--  * user_books.read and user_books.notes, which the site does not use, are neither read nor
--    written, and the views no longer carry `read`;
--  * blocked_with() moves to the schema the API does not expose; the policies keep using it.
--
-- Goes live after the code that names the columns of books it reads.

-- ---------------------------------------------------------------------------
-- books
-- ---------------------------------------------------------------------------

-- every column but added_by; a new column has to be granted here too
revoke select on public.books from anon, authenticated;
grant select (
  id, slug, isbn13, title, authors, publisher, published_year, pages, cover_url, genres,
  external_source, external_id, search_vector, created_at, updated_at, work_id, match_key,
  cover_c1, cover_c2, story_id, language, first_year, work_title, series, other_cover_url,
  other_cover_shown, drawn
) on public.books to anon, authenticated;

create or replace view public.book_cards
with (security_invoker = true)
as
select
  c.id,
  c.slug,
  c.title,
  c.authors,
  c.cover_url,
  c.genres,
  c.published_year,
  c.created_at,
  c.owner_count,
  c.wishlist_count,
  c.review_count,
  c.avg_rating,
  c.isbn13,
  c.search_vector,
  -- an edition somebody has
  c.owner_count > 0 as listed,
  c.pages,
  c.cover_c1,
  c.cover_c2,
  c.story_id,
  c.publisher,
  c.language,
  c.story_owner_count,
  c.edition_count,
  c.lead,
  c.first_year,
  c.drawn
from (
  select
    b.id, b.slug, b.title, b.authors, b.cover_url, b.genres, b.published_year, b.created_at,
    b.isbn13, b.search_vector, b.pages, b.cover_c1, b.cover_c2, b.story_id, b.publisher,
    b.language, b.first_year, b.drawn,
    s.owner_count,
    s.wishlist_count,
    s.review_count,
    s.avg_rating,
    s.story_owner_count,
    s.edition_count,
    row_number() over (
      partition by b.story_id order by s.owner_count desc, b.created_at, b.id
    ) = 1 as lead
  from public.books b
  join public.book_stats s on s.book_id = b.id
) c;

create function public.can_correct_edition(book uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and public.may_correct_edition(can_correct_edition.book, auth.uid());
$$;

comment on function public.can_correct_edition(uuid) is
  'The signed-in reader entered this edition by hand and nobody else has, rated or traded it.';

revoke all on function public.can_correct_edition(uuid) from public, anon, authenticated, service_role;
grant execute on function public.can_correct_edition(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- user_books
-- ---------------------------------------------------------------------------

drop view public.shelf_entries;
drop view public.shelf_genre_counts;
drop view public.reader_cards;

create view public.shelf_entries
with (security_invoker = true)
as
select
  ub.user_id,
  ub.book_id,
  ub.status,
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
  )) as author_key,
  ub.condition,
  ub.edition_chosen,
  b.publisher,
  b.published_year,
  -- a wish is for any edition
  case when ub.status = 'owned' then public.owned_editions(ub.story_id) else 0 end as edition_count,
  b.drawn
from public.user_books ub
join public.books b on b.id = ub.book_id
left join public.reviews r on r.user_id = ub.user_id and r.story_id = ub.story_id;

comment on view public.shelf_entries is
  'A reader''s shelf rows with the book and the reader''s own rating.';

create view public.shelf_genre_counts
with (security_invoker = true)
as
select
  ub.user_id,
  g.genre,
  (count(*) filter (where ub.status = 'owned'))::int as owned_count,
  (count(*) filter (where ub.status = 'wishlist'))::int as wish_count,
  (count(*) filter (where ub.available_for_trade))::int as trade_count
from public.user_books ub
join public.books b on b.id = ub.book_id
cross join lateral unnest(b.genres) as g(genre)
group by ub.user_id, g.genre;

comment on view public.shelf_genre_counts is
  'Books per genre id in each part of a reader''s shelf: owned, wished for, offered for trade.';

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

comment on view public.reader_cards is
  'Readers with a username: shelf and written review counts, search text.';
comment on column public.reader_cards.review_count is
  'Written reviews only (ratings without text are not counted).';
comment on column public.reader_cards.city_key is
  'The city lowercase, trimmed and without accents ("from my city").';

revoke all on public.shelf_entries, public.shelf_genre_counts, public.reader_cards
  from anon, authenticated, service_role;
grant select on public.shelf_entries, public.shelf_genre_counts, public.reader_cards
  to anon, authenticated;

-- the two columns are left out here and in the grants for writing
revoke select on public.user_books from anon, authenticated;
grant select (
  user_id, book_id, status, available_for_trade, condition, created_at, updated_at, story_id,
  edition_chosen
) on public.user_books to anon, authenticated;
revoke insert (read, notes), update (read, notes) on public.user_books from authenticated;

comment on column public.user_books.read is 'Not used by the site; not granted to readers.';
comment on column public.user_books.notes is 'Not used by the site; not granted to readers.';

-- ---------------------------------------------------------------------------
-- blocked_with(): the policies follow the function by its identity; the two functions that name
-- it in their text are written again
-- ---------------------------------------------------------------------------

alter function public.blocked_with(uuid) set schema private;

create or replace function public.can_message(other uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and other is not null
    and other <> auth.uid()
    and not private.blocked_with(other)
    and (
      exists (
        select 1 from public.friendships f
        where f.status = 'accepted'
          and (
            (f.requester_id = auth.uid() and f.addressee_id = other)
            or (f.requester_id = other and f.addressee_id = auth.uid())
          )
      )
      or exists (
        select 1 from public.trade_requests t
        where (t.requester_id = auth.uid() and t.owner_id = other)
           or (t.requester_id = other and t.owner_id = auth.uid())
      )
    );
$$;

create or replace function public.wished_offers()
returns table (
  id uuid,
  slug text,
  title text,
  authors text[],
  cover_url text,
  cover_c1 text,
  cover_c2 text,
  drawn jsonb,
  pages int,
  owner_id uuid,
  owner_username text,
  owner_display_name text,
  owner_city text,
  owner_avatar_url text,
  other_owners int,
  open_initiator text,
  offered_at timestamptz,
  condition text
)
language sql
stable
security invoker
set search_path = ''
as $$
  with offers as (
    select
      ub.book_id,
      ub.updated_at,
      ub.condition,
      t.initiator,
      p.id as owner_id,
      p.username,
      p.display_name,
      p.city,
      p.avatar_url,
      row_number() over (
        partition by ub.story_id order by (t.id is null), ub.updated_at desc, p.id, ub.book_id
      ) as place,
      (count(*) over (partition by ub.story_id))::int - 1 as others
    from public.user_books wish
    join public.user_books ub
      on ub.story_id = wish.story_id and ub.available_for_trade and ub.user_id <> wish.user_id
    join public.profiles p on p.id = ub.user_id
    left join public.trade_requests t
      on t.requester_id = wish.user_id
      and t.owner_id = ub.user_id
      and t.book_id = ub.book_id
      and t.status = 'pending'
    where wish.user_id = auth.uid()
      and wish.status = 'wishlist'
      and p.username is not null
      and not private.blocked_with(p.id)
  )
  select
    b.id,
    b.slug,
    b.title,
    b.authors,
    b.cover_url,
    b.cover_c1,
    b.cover_c2, b.drawn,
    b.pages,
    o.owner_id,
    o.username,
    o.display_name,
    o.city,
    o.avatar_url,
    o.others,
    o.initiator,
    o.updated_at,
    o.condition
  from offers o
  join public.books b on b.id = o.book_id
  where o.place = 1
  order by o.updated_at desc, b.id;
$$;
