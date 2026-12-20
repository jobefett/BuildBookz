-- Redesign, step 4 (trades and similar taste): the condition of a copy, and what the swap
-- tickets, the trade board and the mini shelves read.
--  * user_books.condition: like_new / used / damaged, required from the moment a copy is offered
--    (for trade, or to a reader who wants it). Offers made before this keep working without one.
--  * shelf_entries, trade_board, trade_cards and wished_offers() return it.
--  * trade_board also returns the genres and the cover's colours; trade_board_counts has the
--    number of books per list and genre (tabs and genre filter of /trades).
--  * similar_shelves(readers): the shelves of similar readers, the shared books first.

-- ---------------------------------------------------------------------------
-- the condition of a reader's own copy
-- ---------------------------------------------------------------------------

-- the column exists since the first schema with other values that the app never wrote
alter table public.user_books drop constraint user_books_condition_values;
update public.user_books
set condition = case condition
  when 'new' then 'like_new'
  when 'very_good' then 'used'
  when 'good' then 'used'
  when 'worn' then 'damaged'
end
where condition is not null;
alter table public.user_books
  add constraint user_books_condition_values check (condition in ('like_new', 'used', 'damaged'));

comment on column public.user_books.condition is
  'What the owner says about their copy: like_new, used or damaged; null until it is offered.';

-- A trigger and not a check constraint, because offers from before this migration have no
-- condition and must stay valid. Taking an offer back keeps the condition with the copy; a
-- wish has no copy, so it has no condition.
create function public.user_books_condition()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'wishlist' then
    new.condition := null;
  elsif new.available_for_trade and new.condition is null
    and (tg_op = 'INSERT' or not old.available_for_trade or old.condition is not null) then
    raise exception 'a copy offered for trade needs a condition'
      using errcode = '23514', constraint = 'user_books_trade_requires_condition';
  end if;
  return new;
end;
$$;

create trigger user_books_condition before insert or update on public.user_books
  for each row execute function public.user_books_condition();

revoke all on function public.user_books_condition() from public, anon, authenticated, service_role;

-- an owner who offers their copy to a reader says what it is like first
alter policy "Owners offer books to readers who want them"
  on public.trade_requests
  with check (
    owner_id = (select auth.uid())
    and initiator = 'owner'
    and status = 'pending'
    and offered_book_id is null
    and not public.blocked_with(requester_id)
    and exists (
      select 1 from public.user_books ub
      where ub.user_id = (select auth.uid()) and ub.book_id = trade_requests.book_id
        and ub.status = 'owned' and ub.condition is not null
    )
    and exists (
      select 1 from public.user_books ub
      where ub.user_id = requester_id and ub.book_id = trade_requests.book_id
        and ub.status = 'wishlist'
    )
  );

-- ---------------------------------------------------------------------------
-- shelf_entries: + condition
-- ---------------------------------------------------------------------------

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
  )) as author_key,
  ub.condition
from public.user_books ub
join public.books b on b.id = ub.book_id
left join public.reviews r on r.user_id = ub.user_id and r.book_id = ub.book_id;

-- ---------------------------------------------------------------------------
-- trade_board: + genres, pages, the cover's colours and the condition of every offered copy
-- ---------------------------------------------------------------------------

drop view public.trade_board;

create view public.trade_board
with (security_invoker = true)
as
select
  case when ub.status = 'wishlist' then 'wanted' else 'offers' end as kind,
  b.id as book_id,
  b.slug,
  b.title,
  b.authors,
  b.genres,
  b.pages,
  b.cover_url,
  b.cover_c1,
  b.cover_c2,
  count(*)::int as reader_count,
  max(ub.updated_at) as updated_at,
  jsonb_agg(
    jsonb_build_object(
      'id', p.id,
      'username', p.username,
      'display_name', p.display_name,
      'city', p.city,
      'avatar_url', p.avatar_url,
      'condition', ub.condition
    )
    order by ub.updated_at desc, p.id
  ) as readers
from public.user_books ub
join public.books b on b.id = ub.book_id
join public.profiles p on p.id = ub.user_id
where p.username is not null
  and (ub.available_for_trade or ub.status = 'wishlist')
  and ub.user_id is distinct from auth.uid()
group by 1, b.id;

comment on view public.trade_board is
  'Books offered for trade (kind offers) or wished for (kind wanted), each once with all its readers and the condition of their copies; the signed-in reader''s own left out.';

create view public.trade_board_counts
with (security_invoker = true)
as
select tb.kind, null::text as genre, count(*)::int as book_count
from public.trade_board tb
group by tb.kind
union all
select tb.kind, g.genre, count(*)::int
from public.trade_board tb
cross join lateral unnest(tb.genres) as g (genre)
group by tb.kind, g.genre;

comment on view public.trade_board_counts is
  'Number of books in each list of trade_board: the whole list (genre null) and per genre.';

-- ---------------------------------------------------------------------------
-- trade_cards: + colours, pages and the condition of both copies
--
-- The condition is read from the giver's shelf, so it is current while the trade is open. A copy
-- that left the shelf (its giver confirmed the trade, or removed the book) is not kept any more
-- and has no condition; neither has a copy of a trade that ended.
-- ---------------------------------------------------------------------------

create or replace view public.trade_cards
with (security_invoker = true)
as
select
  t.id,
  t.status,
  t.note,
  t.created_at,
  t.responded_at,
  -- sent: the caller started the request (asked as requester, or offered as owner)
  case when (t.initiator = 'owner') = (t.owner_id = auth.uid()) then 'sent' else 'received' end
    as direction,
  case when t.owner_id = auth.uid() then 'owner' else 'requester' end as my_role,
  t.initiator,
  (case when t.owner_id = auth.uid() then t.owner_done_at else t.requester_done_at end)
    is not null as my_done,
  (case when t.owner_id = auth.uid() then t.requester_done_at else t.owner_done_at end)
    is not null as other_done,
  t.book_id,
  b.slug as book_slug,
  b.title as book_title,
  b.authors as book_authors,
  b.cover_url as book_cover_url,
  t.offered_book_id,
  o.slug as offered_slug,
  o.title as offered_title,
  o.authors as offered_authors,
  o.cover_url as offered_cover_url,
  p.id as other_id,
  p.username as other_username,
  p.display_name as other_display_name,
  p.city as other_city,
  p.avatar_url as other_avatar_url,
  -- trade_contacts RLS shows the contact only once a trade between the two was accepted
  c.contact as other_contact,
  b.pages as book_pages,
  b.cover_c1 as book_cover_c1,
  b.cover_c2 as book_cover_c2,
  bc.user_id is not null as book_kept,
  bc.condition as book_condition,
  o.pages as offered_pages,
  o.cover_c1 as offered_cover_c1,
  o.cover_c2 as offered_cover_c2,
  oc.user_id is not null as offered_kept,
  oc.condition as offered_condition
from public.trade_requests t
join public.books b on b.id = t.book_id
left join public.books o on o.id = t.offered_book_id
join public.profiles p
  on p.id = case when t.owner_id = auth.uid() then t.requester_id else t.owner_id end
left join public.trade_contacts c
  on c.user_id = p.id and t.status in ('accepted', 'completed')
left join public.user_books bc
  on bc.user_id = t.owner_id and bc.book_id = t.book_id and bc.status = 'owned'
  and t.status in ('pending', 'accepted')
left join public.user_books oc
  on oc.user_id = t.requester_id and oc.book_id = t.offered_book_id and oc.status = 'owned'
  and t.status in ('pending', 'accepted');

-- ---------------------------------------------------------------------------
-- wished_offers(): + the condition of the offered copy (otherwise as in home_and_book_page)
-- ---------------------------------------------------------------------------

drop function public.wished_offers();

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
    o.updated_at,
    o.condition
  from offers o
  join public.books b on b.id = o.book_id
  where o.place = 1
  order by o.updated_at desc, b.id;
$$;

comment on function public.wished_offers() is
  'Books on the signed-in reader''s wishlist that other readers offer for trade, each once with one owner, the condition of that copy and the number of other owners.';

-- ---------------------------------------------------------------------------
-- similar_shelves(readers, size): the shelves of up to 30 readers, at most 60 books each
--
-- shared: the book is on the caller's shelf too, with any status on either side, as
-- similar_readers() counts it. Shared books come first, then the owned ones, newest first.
-- ---------------------------------------------------------------------------

create function public.similar_shelves(readers uuid[], size int default 40)
returns table (
  reader_id uuid,
  shared boolean,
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
  select
    s.user_id,
    s.shared,
    b.id,
    b.slug,
    b.title,
    b.authors,
    b.cover_url,
    b.cover_c1,
    b.cover_c2,
    b.pages
  from (select distinct u.reader from unnest(readers[1:30]) as u(reader)) as r
  cross join lateral (
    select ub.user_id, ub.book_id, ub.created_at, (mine.book_id is not null) as shared
    from public.user_books ub
    left join public.user_books mine
      on mine.user_id = auth.uid() and mine.book_id = ub.book_id
    where ub.user_id = r.reader and (ub.status = 'owned' or mine.book_id is not null)
    order by (mine.book_id is not null) desc, ub.created_at desc, ub.book_id
    limit least(greatest(size, 1), 60)
  ) s
  join public.books b on b.id = s.book_id
  order by s.user_id, s.shared desc, s.created_at desc, b.id;
$$;

comment on function public.similar_shelves(uuid[], int) is
  'Shelves in miniature for "Similar taste": the books shared with the signed-in reader first.';

-- ---------------------------------------------------------------------------
-- privileges (functions are executable by PUBLIC by default)
-- ---------------------------------------------------------------------------

revoke all on public.trade_board, public.trade_board_counts from anon, authenticated, service_role;
grant select on public.trade_board, public.trade_board_counts to anon, authenticated;

revoke all on function public.wished_offers(), public.similar_shelves(uuid[], int)
  from public, anon, authenticated, service_role;
grant execute on function public.wished_offers(), public.similar_shelves(uuid[], int)
  to authenticated;
