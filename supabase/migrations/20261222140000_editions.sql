-- Feedback group 5 (items 10, 11): every edition is its own catalogue entry again.
--  * books.story_id: the editions of one book share it (it is the id of the edition stored first).
--    What belongs to the story is shared by its editions: ratings, reviews, wishes and the
--    comparison of shelves. What belongs to a copy stays with the edition: cover, publisher,
--    year, language, owners and trades.
--  * books.language, first_year (when the story was first published), work_title (the title Open
--    Library knows it by), series (free text, only when the source has it), added_by (the reader
--    who entered an edition by hand).
--  * user_books.story_id and reviews.story_id are kept by triggers, so that one rating and one
--    wish per reader and story can be unique, and lists can join on them.
--  * user_books.edition_chosen: the reader said which edition their copy is. Copies shelved
--    before this migration have the edition the site picked.
--  * change_edition(): moves a copy (its condition, offer, open trades and review) to another
--    edition of the same story.
--  * title_lookups: what Wikidata answered for a Serbian title (lookup-book asks it once).

-- ---------------------------------------------------------------------------
-- books
-- ---------------------------------------------------------------------------

alter table public.books
  add column story_id uuid,
  add column language text
    constraint books_language_format check (language ~ '^[a-z]{2,3}$'),
  add column first_year integer
    constraint books_first_year_range check (first_year between -3000 and 2100),
  add column work_title text
    constraint books_work_title_length check (char_length(work_title) between 1 and 300),
  add column series text
    constraint books_series_length check (char_length(series) between 1 and 200),
  add column added_by uuid references public.profiles (id) on delete set null;

-- until now every stored book was a story of its own
alter table public.books disable trigger books_touch;
update public.books set story_id = id;
-- except two production books that are editions of one novel; Open Library keeps the second as a
-- work of its own, without its author
update public.books b
set story_id = first.id, authors = first.authors
from public.books first
where b.external_id = 'OL60795460M' and first.external_id = 'OL22199990M';
alter table public.books enable trigger books_touch;

alter table public.books
  alter column story_id set not null,
  add constraint books_story_id_fkey foreign key (story_id) references public.books (id);

comment on column public.books.story_id is
  'The book this edition belongs to: the id of its edition stored first (its own id for that one).';
comment on column public.books.language is 'ISO 639 code of the edition''s language, or null.';
comment on column public.books.first_year is 'The year the story was first published, or null.';
comment on column public.books.work_title is
  'The title Open Library gives the story, in whatever language that is, or null.';
comment on column public.books.series is 'The series as the source writes it, or null.';
comment on column public.books.added_by is 'The reader who entered this edition by hand, or null.';

create index books_story_idx on public.books (story_id);

-- one row per Open Library work was the old rule
drop index public.books_work_key;
create index books_work_idx on public.books (work_id) where work_id is not null;

create function public.books_story()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.story_id is null then
    new.story_id := new.id;
  elsif new.story_id <> new.id then
    -- an edition points to the first edition, never to another later one
    select b.story_id into new.story_id from public.books b where b.id = new.story_id;
  end if;
  return new;
end;
$$;

create trigger books_story before insert or update of story_id on public.books
  for each row execute function public.books_story();

-- "dune" finds the Serbian edition called "Dina" too
create or replace function public.books_search_vector()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.search_vector :=
    setweight(to_tsvector('simple'::regconfig, public.immutable_unaccent(
      coalesce(new.title, '') || ' ' || coalesce(new.work_title, '')
    )), 'A')
    || setweight(to_tsvector('simple'::regconfig, public.immutable_unaccent(array_to_string(new.authors, ' '))), 'B')
    || setweight(to_tsvector('simple'::regconfig, coalesce(new.isbn13, '') || ' ' || public.immutable_unaccent(coalesce(new.publisher, ''))), 'C');
  return new;
end;
$$;

drop trigger books_search on public.books;
create trigger books_search
  before insert or update of title, work_title, authors, isbn13, publisher on public.books
  for each row execute function public.books_search_vector();

-- ---------------------------------------------------------------------------
-- shelves and reviews know the story of their edition. No foreign key: a trigger writes the
-- column, and a second key to books would make PostgREST refuse every embed of books that does
-- not name one, also in the app that is live while this migration runs.
-- ---------------------------------------------------------------------------

alter table public.user_books
  add column story_id uuid,
  add column edition_chosen boolean not null default false;
alter table public.reviews
  add column story_id uuid;

alter table public.user_books disable trigger user;
update public.user_books ub set story_id = b.story_id from public.books b where b.id = ub.book_id;
alter table public.user_books enable trigger user;
alter table public.reviews disable trigger user;
update public.reviews r set story_id = b.story_id from public.books b where b.id = r.book_id;
alter table public.reviews enable trigger user;

alter table public.user_books alter column story_id set not null;
alter table public.reviews alter column story_id set not null;

comment on column public.user_books.story_id is 'books.story_id of the edition (set by a trigger).';
comment on column public.user_books.edition_chosen is
  'The reader chose this edition for their copy; false while it is the one the site showed.';
comment on column public.reviews.story_id is 'books.story_id of the edition (set by a trigger).';

create index user_books_story_idx on public.user_books (story_id);
create index reviews_story_idx on public.reviews (story_id);
-- a wish is for any edition, and a reader rates a story once
create unique index user_books_wish_key on public.user_books (user_id, story_id)
  where status = 'wishlist';
create unique index reviews_story_key on public.reviews (user_id, story_id);

create function public.reviews_story()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  select b.story_id into new.story_id from public.books b where b.id = new.book_id;
  return new;
end;
$$;

create trigger reviews_story before insert or update of book_id, story_id on public.reviews
  for each row execute function public.reviews_story();

-- A reader who has any edition does not wish for the book any more: such a wish is refused like
-- a second row for the same book, and a wish goes when an edition arrives on the shelf.
create function public.user_books_story()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  select b.story_id into new.story_id from public.books b where b.id = new.book_id;
  if new.status = 'wishlist' then
    new.edition_chosen := false;
    if exists (
      select 1 from public.user_books ub
      where ub.user_id = new.user_id and ub.story_id = new.story_id
        and ub.book_id <> new.book_id and ub.status = 'owned'
    ) then
      raise exception 'the reader already has an edition of this book'
        using errcode = '23505', constraint = 'user_books_wish_for_missing_book';
    end if;
  end if;
  return new;
end;
$$;

create trigger user_books_story before insert or update on public.user_books
  for each row execute function public.user_books_story();

create function public.user_books_wish_fulfilled()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  delete from public.user_books ub
  where ub.user_id = new.user_id and ub.story_id = new.story_id
    and ub.book_id <> new.book_id and ub.status = 'wishlist';
  return null;
end;
$$;

create trigger user_books_wish_fulfilled after insert or update of status, book_id
  on public.user_books for each row when (new.status = 'owned')
  execute function public.user_books_wish_fulfilled();

-- ---------------------------------------------------------------------------
-- change_edition(): "Promeni izdanje"
-- ---------------------------------------------------------------------------

-- The copy is the same object, only its edition was recorded wrong: everything the reader said
-- about it moves along. Requests about the copy that are still open follow it; an open request
-- about an edition the reader did not have is closed first, because the copy now takes its place.
create function public.change_edition(from_book uuid, to_book uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if not exists (
    select 1 from public.user_books ub
    where ub.user_id = me and ub.book_id = from_book and ub.status = 'owned'
  ) then
    raise exception 'the copy is not on the reader''s shelf' using errcode = 'P0002';
  end if;
  if not exists (
    select 1 from public.books a
    join public.books b on b.story_id = a.story_id
    where a.id = from_book and b.id = to_book
  ) then
    raise exception 'an edition of another book' using errcode = '22023';
  end if;

  if from_book = to_book then
    update public.user_books ub set edition_chosen = true
    where ub.user_id = me and ub.book_id = from_book;
    return;
  end if;
  if exists (select 1 from public.user_books ub where ub.user_id = me and ub.book_id = to_book) then
    raise exception 'the reader already has that edition' using errcode = '23505';
  end if;

  update public.trade_requests r
  set status = case when r.initiator = 'owner' then 'cancelled' else 'declined' end
  where r.status = 'pending' and r.owner_id = me and r.book_id = to_book;

  update public.user_books ub set book_id = to_book, edition_chosen = true
  where ub.user_id = me and ub.book_id = from_book;
  update public.reviews r set book_id = to_book where r.user_id = me and r.book_id = from_book;
  update public.trade_requests r set book_id = to_book
  where r.status in ('pending', 'accepted') and r.owner_id = me and r.book_id = from_book;
  update public.trade_requests r set offered_book_id = to_book
  where r.status in ('pending', 'accepted') and r.requester_id = me and r.offered_book_id = from_book;
end;
$$;

comment on function public.change_edition(uuid, uuid) is
  'Moves the signed-in reader''s copy to another edition of the same book, with its condition, offer, review and open trades.';

-- two readers may turn out to swap copies of the same edition after one of them is corrected
alter table public.trade_requests drop constraint trade_requests_offer_differs;
create function public.trade_requests_offer_differs()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.offered_book_id = new.book_id then
    raise exception 'a book cannot be offered for itself'
      using errcode = '23514', constraint = 'trade_requests_offer_differs';
  end if;
  return new;
end;
$$;
create trigger trade_requests_offer_differs before insert on public.trade_requests
  for each row execute function public.trade_requests_offer_differs();

-- ---------------------------------------------------------------------------
-- statistics and lists
--
-- Owners and offers are counted per edition; wishes and ratings per story. A story is
-- represented in lists that name it once by its lead: the edition with the most owners.
-- ---------------------------------------------------------------------------

create or replace view public.book_stats
with (security_invoker = true)
as
select
  b.id as book_id,
  coalesce(c.owner_count, 0) as owner_count,
  coalesce(s.wishlist_count, 0) as wishlist_count,
  coalesce(c.for_trade_count, 0) as for_trade_count,
  coalesce(r.review_count, 0) as review_count,
  r.avg_rating,
  coalesce(s.owner_count, 0) as story_owner_count,
  coalesce(s.for_trade_count, 0) as story_for_trade_count,
  coalesce(s.edition_count, 0) as edition_count
from public.books b
left join (
  select
    book_id,
    count(*) filter (where status = 'owned')::int as owner_count,
    count(*) filter (where available_for_trade)::int as for_trade_count
  from public.user_books
  group by book_id
) c on c.book_id = b.id
left join (
  select
    story_id,
    count(distinct user_id) filter (where status = 'owned')::int as owner_count,
    count(*) filter (where status = 'wishlist')::int as wishlist_count,
    count(*) filter (where available_for_trade)::int as for_trade_count,
    count(distinct book_id) filter (where status = 'owned')::int as edition_count
  from public.user_books
  group by story_id
) s on s.story_id = b.story_id
left join (
  select story_id, count(*)::int as review_count, round(avg(rating), 2) as avg_rating
  from public.reviews
  group by story_id
) r on r.story_id = b.story_id;

comment on view public.book_stats is
  'Counts per edition (owners, offers) and per story (wishes, ratings, owners and offers of any edition, editions with an owner).';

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
  -- an edition somebody has; a story nobody has yet is listed once, when it is wished or rated
  c.owner_count > 0
    or (c.story_owner_count = 0 and c.lead and c.wishlist_count + c.review_count > 0) as listed,
  c.pages,
  c.cover_c1,
  c.cover_c2,
  c.story_id,
  c.publisher,
  c.language,
  c.story_owner_count,
  c.edition_count,
  c.lead,
  c.first_year
from (
  select
    b.*,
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

comment on view public.book_cards is
  'Catalogue list entries, one per edition: book basics with counts, searchable; listed = someone keeps it, lead = the edition that stands for its story.';

-- how many editions of a story readers have: lists name publisher and year when there are several
create function public.owned_editions(story uuid)
returns int
language sql
stable
security invoker
set search_path = ''
as $$
  select count(distinct ub.book_id)::int
  from public.user_books ub
  where ub.story_id = story and ub.status = 'owned';
$$;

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
  ub.condition,
  ub.edition_chosen,
  b.publisher,
  b.published_year,
  -- a wish is for any edition
  case when ub.status = 'owned' then public.owned_editions(ub.story_id) else 0 end as edition_count
from public.user_books ub
join public.books b on b.id = ub.book_id
left join public.reviews r on r.user_id = ub.user_id and r.story_id = ub.story_id;

-- the signed-in reader's status of several books at once: any edition counts, and edition_id is
-- the one they have (or wished from)
create function public.shelf_statuses(books uuid[])
returns table (book_id uuid, status text, edition_id uuid)
language sql
stable
security invoker
set search_path = ''
as $$
  select distinct on (b.id) b.id, ub.status, ub.book_id
  from public.books b
  join public.user_books ub on ub.story_id = b.story_id and ub.user_id = auth.uid()
  where b.id = any (books[1:500])
  order by b.id, (ub.status = 'owned') desc, (ub.book_id = b.id) desc, ub.created_at;
$$;

comment on function public.shelf_statuses(uuid[]) is
  'The signed-in reader''s shelf status of each of these books, counting every edition of it.';

-- ---------------------------------------------------------------------------
-- trades: offers name an edition, a wish is for any edition
-- ---------------------------------------------------------------------------

drop view public.trade_board_counts;
drop view public.trade_board;

create view public.trade_board
with (security_invoker = true)
as
with entries as (
  select
    case when ub.status = 'wishlist' then 'wanted' else 'offers' end as kind,
    ub.story_id,
    ub.updated_at,
    ub.condition,
    ub.user_id,
    -- wishes for a story stand together, under the edition the newest wish was made from
    case
      when ub.status = 'wishlist' then
        first_value(ub.book_id) over (
          partition by ub.story_id, ub.status order by ub.updated_at desc, ub.user_id
        )
      else ub.book_id
    end as shown_id
  from public.user_books ub
  join public.profiles p on p.id = ub.user_id
  where p.username is not null
    and (ub.available_for_trade or ub.status = 'wishlist')
    and ub.user_id is distinct from auth.uid()
)
select
  e.kind,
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
  max(e.updated_at) as updated_at,
  jsonb_agg(
    jsonb_build_object(
      'id', p.id,
      'username', p.username,
      'display_name', p.display_name,
      'city', p.city,
      'avatar_url', p.avatar_url,
      'condition', e.condition
    )
    order by e.updated_at desc, p.id
  ) as readers,
  b.story_id,
  b.publisher,
  b.published_year,
  b.language
from entries e
join public.books b on b.id = e.shown_id
join public.profiles p on p.id = e.user_id
group by e.kind, b.id;

comment on view public.trade_board is
  'Editions offered for trade (kind offers) and stories wished for (kind wanted), each once with all its readers and the condition of their copies; the signed-in reader''s own left out.';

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

-- an owner offers their edition to a reader who wishes for the story
alter policy "Owners offer books to readers who want them"
  on public.trade_requests
  with check (
    owner_id = (select auth.uid())
    and initiator = 'owner'
    and status = 'pending'
    and not public.blocked_with(requester_id)
    and exists (
      select 1 from public.user_books ub
      where ub.user_id = (select auth.uid()) and ub.book_id = trade_requests.book_id
        and ub.status = 'owned' and ub.condition is not null
    )
    and exists (
      select 1 from public.user_books ub
      join public.books b on b.story_id = ub.story_id
      where b.id = trade_requests.book_id and ub.user_id = requester_id
        and ub.status = 'wishlist'
    )
    and (
      offered_book_id is null
      or exists (
        select 1 from public.user_books ub
        where ub.user_id = requester_id and ub.book_id = offered_book_id
          and ub.status = 'owned' and ub.available_for_trade
      )
    )
  );

-- as in trades_3, but the book that arrives closes the caller's requests for any edition of it,
-- and its edition is the one the trade names
create or replace function public.complete_trade(trade uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  t public.trade_requests;
  gives uuid;
  receives uuid;
begin
  select r.* into t
  from public.trade_requests r
  where r.id = trade and me in (r.requester_id, r.owner_id)
  for update;

  if not found then
    raise exception 'trade request not found' using errcode = 'P0002';
  end if;
  if t.status <> 'accepted' then
    raise exception 'only an accepted trade can be confirmed' using errcode = '22023';
  end if;

  if me = t.owner_id then
    if t.owner_done_at is not null then
      raise exception 'already confirmed' using errcode = '22023';
    end if;
    gives := t.book_id;
    receives := t.offered_book_id;
  else
    if t.requester_done_at is not null then
      raise exception 'already confirmed' using errcode = '22023';
    end if;
    gives := t.offered_book_id;
    receives := t.book_id;
  end if;

  if gives is not null then
    delete from public.user_books ub where ub.user_id = me and ub.book_id = gives;

    -- the copy is gone: close the caller's other open requests about it
    update public.trade_requests r
    set status = case when r.initiator = 'owner' then 'cancelled' else 'declined' end
    where r.id <> trade and r.status = 'pending' and r.owner_id = me and r.book_id = gives;
    update public.trade_requests r
    set status = case when r.initiator = 'owner' then 'declined' else 'cancelled' end
    where r.id <> trade and r.status = 'pending' and r.requester_id = me
      and r.offered_book_id = gives;
  end if;

  if receives is not null then
    insert into public.user_books (user_id, book_id, status, edition_chosen)
    values (me, receives, 'owned', true)
    on conflict (user_id, book_id) do update set status = 'owned', edition_chosen = true
      where public.user_books.status = 'wishlist';

    -- the caller has the book now: close their other open requests and offers for it
    update public.trade_requests r
    set status = case when r.initiator = 'owner' then 'declined' else 'cancelled' end
    where r.id <> trade and r.status = 'pending' and r.requester_id = me
      and r.book_id in (
        select other.id from public.books other
        join public.books got on got.story_id = other.story_id
        where got.id = receives
      );
  end if;

  update public.trade_requests r
  set owner_done_at = case when me = r.owner_id then now() else r.owner_done_at end,
      requester_done_at = case when me = r.requester_id then now() else r.requester_done_at end
  where r.id = trade
  returning r.* into t;

  if t.owner_done_at is not null and t.requester_done_at is not null then
    update public.trade_requests r set status = 'completed' where r.id = trade;
    return 'completed';
  end if;
  return t.status;
end;
$$;

-- + the edition of both books: a swap is about two concrete copies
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
  oc.condition as offered_condition,
  t.gift,
  t.answered_at is not null as answered,
  t.failed_by = auth.uid() as failed_by_me,
  t.failed_reason,
  t.failed_note,
  b.publisher as book_publisher,
  b.published_year as book_year,
  o.publisher as offered_publisher,
  o.published_year as offered_year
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

create or replace function public.wished_offers()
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

-- ---------------------------------------------------------------------------
-- comparing shelves: any edition of a book is the same book
-- ---------------------------------------------------------------------------

create or replace function public.similar_readers()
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
    select distinct ub.story_id from public.user_books ub where ub.user_id = auth.uid()
  ),
  shared as (
    select ub.user_id, count(distinct ub.story_id)::int as shared_count
    from public.user_books ub
    join mine on mine.story_id = ub.story_id
    where ub.user_id <> auth.uid()
    group by ub.user_id
  ),
  sizes as (
    select ub.user_id, count(distinct ub.story_id)::int as shelf_size
    from public.user_books ub
    where ub.user_id in (select s.user_id from shared s)
    group by ub.user_id
  ),
  taste as (
    select other.user_id, avg(abs(other.rating - me.rating))::numeric as diff
    from public.reviews other
    join public.reviews me on me.story_id = other.story_id and me.user_id = auth.uid()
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

create or replace function public.my_connections()
returns table (
  id uuid,
  username text,
  display_name text,
  city text,
  avatar_url text,
  relation text,
  book_count int,
  shared_count int,
  since timestamptz
)
language sql
stable
security invoker
set search_path = ''
as $$
  with mine as (
    select ub.story_id from public.user_books ub where ub.user_id = auth.uid()
  ),
  links as (
    select
      case when f.requester_id = auth.uid() then f.addressee_id else f.requester_id end as other_id,
      case
        when f.status = 'accepted' then 'friend'
        when f.addressee_id = auth.uid() then 'incoming'
        else 'sent'
      end as relation,
      coalesce(f.accepted_at, f.created_at) as since
    from public.friendships f
    where auth.uid() in (f.requester_id, f.addressee_id)
  )
  select
    p.id,
    p.username,
    p.display_name,
    p.city,
    p.avatar_url,
    l.relation,
    (select count(*)::int from public.user_books ub where ub.user_id = p.id) as book_count,
    (select count(distinct ub.story_id)::int from public.user_books ub
     where ub.user_id = p.id and ub.story_id in (select m.story_id from mine m)) as shared_count,
    l.since
  from links l
  join public.profiles p on p.id = l.other_id
  where p.username is not null;
$$;

create or replace function public.similar_shelves(readers uuid[], size int default 40)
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
  with mine as (
    select distinct ub.story_id from public.user_books ub where ub.user_id = auth.uid()
  )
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
    select ub.user_id, ub.book_id, ub.created_at, (m.story_id is not null) as shared
    from public.user_books ub
    left join mine m on m.story_id = ub.story_id
    where ub.user_id = r.reader and (ub.status = 'owned' or m.story_id is not null)
    order by (m.story_id is not null) desc, ub.created_at desc, ub.book_id
    limit least(greatest(size, 1), 60)
  ) s
  join public.books b on b.id = s.book_id
  order by s.user_id, s.shared desc, s.created_at desc, b.id;
$$;

create or replace function public.recommended_books()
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
      r.story_id,
      sum(p.match * (r.rating - 3))::int as score,
      count(*)::int as recommender_count
    from public.reviews r
    join peers p on p.id = r.user_id
    where r.rating >= 4
      and not exists (
        select 1 from public.user_books ub
        where ub.user_id = auth.uid() and ub.story_id = r.story_id
      )
      and not exists (
        select 1 from public.reviews mine
        where mine.user_id = auth.uid() and mine.story_id = r.story_id
      )
    group by r.story_id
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
    c.story_owner_count::int,
    c.avg_rating::numeric,
    l.score,
    l.recommender_count
  from liked l
  join public.book_cards c on c.story_id = l.story_id and c.lead
  order by l.score desc, l.recommender_count desc, c.title, c.id;
$$;

create or replace function public.similar_books(book uuid)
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
    select b.story_id, b.authors, b.genres from public.books b where b.id = similar_books.book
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
    c.story_owner_count::int,
    c.avg_rating::numeric
  from public.book_cards c
  cross join source s
  where c.listed
    and c.lead
    and c.story_id <> s.story_id
    and (c.authors && s.authors or c.genres && s.genres)
  order by
    (c.authors && s.authors) desc,
    (select sum(w.weight) from weights w where w.genre = any (c.genres)) desc nulls last,
    c.story_owner_count desc,
    c.avg_rating desc nulls last,
    c.title,
    c.id
  limit 24;
$$;

-- ---------------------------------------------------------------------------
-- friends_feed(): a book put on the shelf the day it was rated is told once, whichever edition
-- ---------------------------------------------------------------------------

create or replace function public.friends_feed()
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
      r.rating::int as rating,
      r.story_id
    from public.reviews r
    join friends on friends.id = r.user_id
  ),
  events as (
    select o.kind, o.user_id, o.book_id, o.at, o.rating from opinions o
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
        and o.story_id = ub.story_id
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

-- ---------------------------------------------------------------------------
-- lookup-book: stored books with their story, and the remembered Serbian titles
-- ---------------------------------------------------------------------------

drop function public.match_books(jsonb);

create function public.match_books(items jsonb)
returns table (
  id uuid,
  slug text,
  isbn13 text,
  external_source text,
  external_id text,
  work_id text,
  match_key text,
  story_id uuid
)
language sql
stable
set search_path = ''
as $$
  select
    b.id, b.slug, b.isbn13, b.external_source, b.external_id, b.work_id, b.match_key, b.story_id
  from public.books b
  where b.match_key in (
    select public.book_match_key(item ->> 'title', item ->> 'author')
    from jsonb_array_elements(coalesce(items, '[]'::jsonb)) as item
  )
  order by b.created_at, b.id;
$$;

comment on function public.match_books(jsonb) is
  'Stored books whose match_key equals one of the {title, author} pairs, oldest first.';

-- An edition entered by hand can be corrected by its reader while it is only theirs. A function,
-- so that the service role does not need to read shelves, reviews and trades.
create function public.may_correct_edition(book uuid, reader uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
      select 1 from public.books b
      where b.id = may_correct_edition.book and b.added_by = may_correct_edition.reader
    )
    and not exists (
      select 1 from public.user_books ub
      where ub.book_id = may_correct_edition.book and ub.user_id <> may_correct_edition.reader
    )
    and not exists (
      select 1 from public.reviews r
      where r.book_id = may_correct_edition.book and r.user_id <> may_correct_edition.reader
    )
    and not exists (
      select 1 from public.trade_requests t
      where may_correct_edition.book in (t.book_id, t.offered_book_id)
    );
$$;

comment on function public.may_correct_edition(uuid, uuid) is
  'The reader entered this edition by hand and nobody else has, rated or traded it.';

create table public.title_lookups (
  title text primary key
    constraint title_lookups_title_length check (char_length(title) between 1 and 200),
  original_title text,
  author text,
  checked_at timestamptz not null default now(),
  constraint title_lookups_both check ((original_title is null) = (author is null))
);

comment on table public.title_lookups is
  'What Wikidata knows a Serbian title as (original title and author, null when nothing was found). Written and read only by lookup-book.';

alter table public.title_lookups enable row level security;

-- ---------------------------------------------------------------------------
-- privileges
-- ---------------------------------------------------------------------------

grant insert (edition_chosen), update (edition_chosen) on public.user_books to authenticated;

revoke all on public.book_stats, public.book_cards, public.shelf_entries, public.trade_board,
  public.trade_board_counts, public.trade_cards, public.title_lookups
  from anon, authenticated, service_role;
grant select on public.book_stats, public.book_cards, public.shelf_entries, public.trade_board,
  public.trade_board_counts to anon, authenticated;
grant select on public.trade_cards to authenticated;
grant select, insert, update on public.title_lookups to service_role;

-- a reader corrects the edition they entered (lookup-book checks may_correct_edition() first)
grant update (title, publisher, published_year, pages, isbn13, language) on public.books
  to service_role;

revoke all on function
  public.books_story(),
  public.reviews_story(),
  public.user_books_story(),
  public.user_books_wish_fulfilled(),
  public.trade_requests_offer_differs(),
  public.change_edition(uuid, uuid),
  public.owned_editions(uuid),
  public.shelf_statuses(uuid[]),
  public.match_books(jsonb),
  public.may_correct_edition(uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.owned_editions(uuid) to anon, authenticated;
grant execute on function public.change_edition(uuid, uuid), public.shelf_statuses(uuid[])
  to authenticated;
grant execute on function public.match_books(jsonb), public.may_correct_edition(uuid, uuid)
  to service_role;

-- ---------------------------------------------------------------------------
-- data: language, first year and series of the books stored so far (production only), read from
-- Open Library on 2026-12-22. Corrected by hand, where Open Library is wrong: the first years of
-- "I Am Legend", "Legacy" and "Great Sky River"; publisher's imprints given as a series are left
-- out.
-- ---------------------------------------------------------------------------

update public.books b
set language = d.language, first_year = d.first_year, series = d.series
from (values
  ('OL7500941M', 'en', 1965, null),
  ('OL7525229M', 'en', 1969, 'Dune (2)'),
  ('OL27305728M', 'en', 1981, null),
  ('OL20514437M', 'en', 1985, null),
  ('OL32838419M', 'en', 1979, null),
  ('OL48061884M', 'en', 1989, null),
  ('OL10936446M', 'en', 1954, null),
  ('OL28806700M', 'en', 1985, null),
  ('OL9513110M', 'en', 1995, 'Eon'),
  ('OL35664902M', 'pt', 2017, null),
  ('OL58688990M', 'en', 1969, null),
  ('OL24961127M', 'en', 1989, 'Hyperion Cantos'),
  ('OL24975267M', 'en', 1990, null),
  ('OL22859843M', 'en', 1996, 'Hyperion Cantos'),
  ('OL660298M', 'en', 1997, 'Hyperion Cantos'),
  ('OL28655062M', 'en', 1997, null),
  ('OL33003710M', 'en', 1977, null),
  ('OL2409051M', 'en', 1987, null),
  ('OL17569603M', 'en', 1984, null),
  ('OL1082848M', 'en', 1994, null),
  ('OL7537704M', 'en', 1989, 'Galactic Center Series'),
  ('OL1278016M', 'en', 1995, null),
  ('OL27080811M', 'en', 1973, null),
  ('OL1428297M', 'en', 1993, null),
  ('OL47807138M', 'en', 1972, null),
  ('OL51566464M', 'en', 1951, 'Foundation: Book 1'),
  ('OL27513465M', 'en', 1980, null),
  ('OL1888983M', 'en', 1991, 'The Snow Queen Cycle'),
  ('OL18319483M', 'en', 1988, null),
  ('OL26927446M', 'en', 2015, null),
  ('OL60795460M', 'en', 1960, null),
  ('OL11347826M', 'en', 1990, 'Wheel of Time (1)'),
  ('OL22199990M', 'en', 1960, null),
  ('OL46857692M', 'en', 2003, null),
  ('OL53232256M', 'en', 2022, null),
  ('OL24199163M', 'en', 1968, null)
) as d(external_id, language, first_year, series)
where b.external_source = 'openlibrary' and b.external_id = d.external_id;
