-- Redesign, step 3 (home, book page, the wall of covers): what those pages read. Everything is
-- worked out from rows that exist anyway; nothing new is stored.
--  * friends_feed(): news from the signed-in reader's friends ("Kod prijatelja").
--  * friends_books(): the books friends own, newest first (the wall behind the greeting).
--  * wished_offers(): books on the reader's wishlist that someone offers for trade.
--  * similar_books(book): more by the same author, then books with the same genres.
--  * shelf_previews(readers): the newest books on several shelves at once (mini shelves).
--  * site_totals gets the number of copies offered for trade.
--
-- All functions are security invoker, so RLS decides: friendships and trade requests are only
-- visible to the two readers of each, shelves and reviews are public.

create index user_books_user_created_idx on public.user_books (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- friends_feed(): one line per friend, kind and day, with the newest book and how many more
--
--   kinds     added (on the shelf), wants (wishlist), rated, reviewed (a rating with text)
--   at        when the row was made; for a written review its last change, because the text is
--             often added to an older rating
--   grouping  a friend who adds ten books in an evening is one line ("Dune and 9 more"); a
--             written review always has its own line
--   left out  a book put on the shelf the same day it was rated or reviewed: that line says more
-- ---------------------------------------------------------------------------

create function public.friends_feed()
returns table (
  kind text,
  at timestamptz,
  more int,
  rating int,
  reader_id uuid,
  username text,
  display_name text,
  avatar_url text,
  book_id uuid,
  slug text,
  title text,
  authors text[],
  cover_url text,
  cover_c1 text,
  cover_c2 text
)
language sql
stable
security invoker
set search_path = ''
as $$
  with friends as (
    select case when f.requester_id = auth.uid() then f.addressee_id else f.requester_id end as id
    from public.friendships f
    where f.status = 'accepted' and auth.uid() in (f.requester_id, f.addressee_id)
  ),
  opinions as (
    select
      case when r.body is null then 'rated' else 'reviewed' end as kind,
      r.user_id,
      r.book_id,
      case when r.body is null then r.created_at else r.updated_at end as at,
      r.rating::int as rating
    from public.reviews r
    join friends on friends.id = r.user_id
  ),
  events as (
    select * from opinions
    union all
    select
      case when ub.status = 'owned' then 'added' else 'wants' end,
      ub.user_id,
      ub.book_id,
      ub.created_at,
      null
    from public.user_books ub
    join friends on friends.id = ub.user_id
    where not exists (
      select 1 from opinions o
      where o.user_id = ub.user_id
        and o.book_id = ub.book_id
        and (o.at at time zone 'UTC')::date = (ub.created_at at time zone 'UTC')::date
    )
  ),
  ranked as (
    select
      e.*,
      row_number() over (same_day order by e.at desc, e.book_id) as place,
      (count(*) over same_day)::int - 1 as more
    from events e
    window same_day as (
      partition by
        e.user_id,
        e.kind,
        (e.at at time zone 'UTC')::date,
        case when e.kind = 'reviewed' then e.book_id end
    )
  )
  select
    r.kind,
    r.at,
    r.more,
    r.rating,
    p.id,
    p.username,
    p.display_name,
    p.avatar_url,
    b.id,
    b.slug,
    b.title,
    b.authors,
    b.cover_url,
    b.cover_c1,
    b.cover_c2
  from ranked r
  join public.profiles p on p.id = r.user_id
  join public.books b on b.id = r.book_id
  where r.place = 1 and p.username is not null
  order by r.at desc, p.id, r.kind, b.id;
$$;

comment on function public.friends_feed() is
  'News from the signed-in reader''s friends, newest first: books added, wished for, rated and reviewed, one line per friend, kind and day.';

-- ---------------------------------------------------------------------------
-- friends_books(): every book a friend owns, once, the newest arrival first
-- ---------------------------------------------------------------------------

create function public.friends_books()
returns table (
  id uuid,
  cover_url text,
  cover_c1 text,
  cover_c2 text,
  added_at timestamptz
)
language sql
stable
security invoker
set search_path = ''
as $$
  select b.id, b.cover_url, b.cover_c1, b.cover_c2, max(ub.created_at) as added_at
  from public.friendships f
  join public.user_books ub
    on ub.user_id = case when f.requester_id = auth.uid() then f.addressee_id else f.requester_id end
  join public.books b on b.id = ub.book_id
  where f.status = 'accepted'
    and auth.uid() in (f.requester_id, f.addressee_id)
    and ub.status = 'owned'
  group by b.id
  order by added_at desc, b.id;
$$;

comment on function public.friends_books() is
  'The books the signed-in reader''s friends own, each once, the newest on a shelf first.';

-- ---------------------------------------------------------------------------
-- wished_offers(): each wished book that is offered for trade, once, with one owner
--
-- The owner with whom the reader has an open request about the book comes first, then the
-- newest offer; open_initiator says who started that request (as in trade_requests). Readers
-- blocked in either direction are left out, because neither could ask the other.
-- ---------------------------------------------------------------------------

create function public.wished_offers()
returns table (
  id uuid,
  slug text,
  title text,
  authors text[],
  cover_url text,
  cover_c1 text,
  cover_c2 text,
  pages int,
  owner_id uuid,
  owner_username text,
  owner_display_name text,
  owner_city text,
  owner_avatar_url text,
  other_owners int,
  open_initiator text,
  offered_at timestamptz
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
      t.initiator,
      p.id as owner_id,
      p.username,
      p.display_name,
      p.city,
      p.avatar_url,
      row_number() over (
        partition by ub.book_id order by (t.id is null), ub.updated_at desc, p.id
      ) as place,
      (count(*) over (partition by ub.book_id))::int - 1 as others
    from public.user_books wish
    join public.user_books ub
      on ub.book_id = wish.book_id and ub.available_for_trade and ub.user_id <> wish.user_id
    join public.profiles p on p.id = ub.user_id
    left join public.trade_requests t
      on t.requester_id = wish.user_id
      and t.owner_id = ub.user_id
      and t.book_id = ub.book_id
      and t.status = 'pending'
    where wish.user_id = auth.uid()
      and wish.status = 'wishlist'
      and p.username is not null
      and not public.blocked_with(p.id)
  )
  select
    b.id,
    b.slug,
    b.title,
    b.authors,
    b.cover_url,
    b.cover_c1,
    b.cover_c2,
    b.pages,
    o.owner_id,
    o.username,
    o.display_name,
    o.city,
    o.avatar_url,
    o.others,
    o.initiator,
    o.updated_at
  from offers o
  join public.books b on b.id = o.book_id
  where o.place = 1
  order by o.updated_at desc, b.id;
$$;

comment on function public.wished_offers() is
  'Books on the signed-in reader''s wishlist that other readers offer for trade, each once with one owner and the number of others.';

-- ---------------------------------------------------------------------------
-- similar_books(book): at most 24 listed books, the same author first, then by shared genres;
-- a genre few books have says more than one that many have
-- ---------------------------------------------------------------------------

create function public.similar_books(book uuid)
returns table (
  id uuid,
  slug text,
  title text,
  authors text[],
  cover_url text,
  cover_c1 text,
  cover_c2 text,
  pages int,
  genres text[],
  owner_count int,
  avg_rating numeric
)
language sql
stable
security invoker
set search_path = ''
as $$
  with source as (
    select b.id, b.authors, b.genres from public.books b where b.id = similar_books.book
  ),
  weights as (
    select g.genre, 1.0 / greatest(g.book_count, 1) as weight
    from public.genre_counts g, source s
    where g.genre = any (s.genres)
  )
  select
    c.id,
    c.slug,
    c.title,
    c.authors,
    c.cover_url,
    c.cover_c1,
    c.cover_c2,
    c.pages,
    c.genres,
    c.owner_count::int,
    c.avg_rating::numeric
  from public.book_cards c
  cross join source s
  where c.listed
    and c.id <> s.id
    and (c.authors && s.authors or c.genres && s.genres)
  order by
    (c.authors && s.authors) desc,
    (select sum(w.weight) from weights w where w.genre = any (c.genres)) desc nulls last,
    c.owner_count desc,
    c.avg_rating desc nulls last,
    c.title,
    c.id
  limit 24;
$$;

comment on function public.similar_books(uuid) is
  'Listed books like this one: by the same author, then those sharing its rarer genres.';

-- ---------------------------------------------------------------------------
-- shelf_previews(readers, size): the newest owned books of up to 30 readers, at most 40 each
-- ---------------------------------------------------------------------------

create function public.shelf_previews(readers uuid[], size int default 24)
returns table (
  reader_id uuid,
  id uuid,
  slug text,
  title text,
  authors text[],
  cover_url text,
  cover_c1 text,
  cover_c2 text,
  pages int
)
language sql
stable
security invoker
set search_path = ''
as $$
  select s.user_id, b.id, b.slug, b.title, b.authors, b.cover_url, b.cover_c1, b.cover_c2, b.pages
  from (select distinct u.reader from unnest(readers[1:30]) as u(reader)) as r
  cross join lateral (
    select ub.user_id, ub.book_id, ub.created_at
    from public.user_books ub
    where ub.user_id = r.reader and ub.status = 'owned'
    order by ub.created_at desc, ub.book_id
    limit least(greatest(size, 1), 40)
  ) s
  join public.books b on b.id = s.book_id
  order by s.user_id, s.created_at desc, b.id;
$$;

comment on function public.shelf_previews(uuid[], int) is
  'The newest books several readers own, for shelves in miniature.';

-- ---------------------------------------------------------------------------
-- site_totals: the guest home page also says how many copies are offered for trade
-- ---------------------------------------------------------------------------

create or replace view public.site_totals
with (security_invoker = true)
as
select
  (select count(*) from public.book_cards where listed)::int as book_count,
  (select count(*) from public.profiles where username is not null)::int as reader_count,
  (select count(*) from public.user_books where status = 'owned')::int as owned_count,
  (select count(*) from public.reviews)::int as rating_count,
  (select count(*) from public.reviews where body is not null)::int as review_count,
  (select count(*) from public.user_books where available_for_trade)::int as trade_count;

-- ---------------------------------------------------------------------------
-- privileges (functions are executable by PUBLIC by default)
-- ---------------------------------------------------------------------------

revoke all on public.site_totals from anon, authenticated, service_role;
grant select on public.site_totals to anon, authenticated;

revoke all on function
  public.friends_feed(),
  public.friends_books(),
  public.wished_offers(),
  public.similar_books(uuid),
  public.shelf_previews(uuid[], int)
  from public, anon, authenticated, service_role;

grant execute on function
  public.friends_feed(),
  public.friends_books(),
  public.wished_offers()
  to authenticated;
grant execute on function
  public.similar_books(uuid),
  public.shelf_previews(uuid[], int)
  to anon, authenticated;
