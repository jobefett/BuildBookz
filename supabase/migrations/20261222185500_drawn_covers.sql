-- Corrections after feedback group 5.
--  * books.other_cover_url: a picture of another edition, for an edition without one of its own.
--    It gives the drawn cover its shade; when the reader who described the edition chose it
--    (other_cover_shown), it is shown, visibly cut by the book's own title. Triggers keep it from
--    the stored editions of the same book, lookup-book from the Open Library work.
--  * books.drawn: all the app needs to draw the cover of an edition without a picture, in one
--    column, so that every list hands it on as it is; null when there is a picture.
--  * the catalogue lists only books somebody has. Wished and rated ones that nobody has are found
--    by search, on their own page and in the trade lists.
--  * three books that were stored only because somebody clicked on their title are removed.

-- ---------------------------------------------------------------------------
-- the drawn cover
-- ---------------------------------------------------------------------------

create function public.drawn_cover(
  cover_url text,
  other_cover_url text,
  other_cover_shown boolean,
  publisher text,
  published_year int,
  genres text[]
)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select case when cover_url is null then
    jsonb_build_object(
      'publisher', publisher,
      'year', published_year,
      'genres', to_jsonb(genres),
      'cover', other_cover_url,
      'cut', other_cover_shown
    )
  end;
$$;

comment on function public.drawn_cover(text, text, boolean, text, int, text[]) is
  'What the app needs to draw the cover of an edition without a picture (books.drawn).';

revoke all on function public.drawn_cover(text, text, boolean, text, int, text[])
  from public, anon, authenticated, service_role;
-- the generated column is worked out as the role that writes the row
grant execute on function public.drawn_cover(text, text, boolean, text, int, text[])
  to service_role;

alter table public.books
  add column other_cover_url text
    constraint books_other_cover_url_https check (other_cover_url ~ '^https://'),
  add column other_cover_shown boolean not null default false,
  add constraint books_other_cover_needed
    check (cover_url is null or other_cover_url is null),
  add constraint books_other_cover_shown_known
    check (not other_cover_shown or other_cover_url is not null),
  add column drawn jsonb generated always as (
    public.drawn_cover(
      cover_url, other_cover_url, other_cover_shown, publisher, published_year, genres
    )
  ) stored;

comment on column public.books.other_cover_url is
  'A picture of another edition of the same book, for an edition without one; cover_c1 and cover_c2 are its colours then.';
comment on column public.books.other_cover_shown is
  'The reader who described the edition chose that picture: it is shown, cut by the book''s own title. Otherwise it only gives the drawn cover its shade.';
comment on column public.books.drawn is
  'What the app needs to draw the cover; null when the edition has a picture.';

-- After books_story (triggers run by name): an edition without a picture takes one of its book.
create function public.books_story_cover()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  other record;
begin
  if new.cover_url is not null then
    new.other_cover_url := null;
    new.other_cover_shown := false;
  elsif new.other_cover_url is null then
    new.other_cover_shown := false;
    select b.cover_url, b.cover_c1, b.cover_c2 into other
    from public.books b
    where b.story_id = new.story_id and b.id <> new.id and b.cover_url is not null
    order by b.created_at, b.id
    limit 1;
    if found then
      new.other_cover_url := other.cover_url;
      new.cover_c1 := other.cover_c1;
      new.cover_c2 := other.cover_c2;
    end if;
  end if;
  return new;
end;
$$;

create trigger books_story_cover
  before insert or update of cover_url, other_cover_url, story_id on public.books
  for each row execute function public.books_story_cover();

-- ... and editions stored before the first picture of their book take it when it arrives
create function public.books_share_cover()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  update public.books b
  set other_cover_url = new.cover_url, cover_c1 = new.cover_c1, cover_c2 = new.cover_c2
  where b.story_id = new.story_id
    and b.id <> new.id
    and b.cover_url is null
    and b.other_cover_url is null;
  return null;
end;
$$;

create trigger books_share_cover after insert or update of cover_url on public.books
  for each row when (new.cover_url is not null)
  execute function public.books_share_cover();

revoke all on function public.books_story_cover(), public.books_share_cover()
  from public, anon, authenticated, service_role;
grant update (other_cover_url, other_cover_shown, cover_c1, cover_c2) on public.books
  to service_role;

-- the editions stored so far
alter table public.books disable trigger books_touch;
update public.books set other_cover_url = null where cover_url is null;
alter table public.books enable trigger books_touch;

-- ---------------------------------------------------------------------------
-- books nobody has and nobody asked for: stored by opening their title on "Add a book", which
-- does not store anything any more
-- ---------------------------------------------------------------------------

delete from public.books b
where b.slug in ('the-gods-themselves', 'legacy', 'i-am-legend')
  and b.external_source = 'openlibrary'
  and not exists (select 1 from public.user_books ub where ub.book_id = b.id)
  and not exists (select 1 from public.reviews r where r.book_id = b.id)
  and not exists (
    select 1 from public.trade_requests t where b.id in (t.book_id, t.offered_book_id)
  )
  and not exists (select 1 from public.books e where e.story_id = b.id and e.id <> b.id);

-- ---------------------------------------------------------------------------
-- titles in any language
-- ---------------------------------------------------------------------------

comment on table public.title_lookups is
  'Which book a title in some language names, as Wikidata or Wikipedia know it (original title and author, null when neither did). Written and read only by lookup-book.';

-- what was not found so far was asked in another way
delete from public.title_lookups where original_title is null;

-- ---------------------------------------------------------------------------
-- views: the drawn cover, and a catalogue of books somebody has
-- ---------------------------------------------------------------------------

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
  'Catalogue list entries, one per edition: book basics with counts, searchable; listed = someone has it, lead = the edition that stands for its story.';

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
  case when ub.status = 'owned' then public.owned_editions(ub.story_id) else 0 end as edition_count,
  b.drawn
from public.user_books ub
join public.books b on b.id = ub.book_id
left join public.reviews r on r.user_id = ub.user_id and r.story_id = ub.story_id;

create or replace view public.trade_board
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
  b.language,
  b.drawn
from entries e
join public.books b on b.id = e.shown_id
join public.profiles p on p.id = e.user_id
group by e.kind, b.id;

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
  o.published_year as offered_year,
  b.drawn as book_drawn,
  o.drawn as offered_drawn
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
-- lists worked out by functions: the same, with the drawn cover
-- ---------------------------------------------------------------------------

drop function public.friends_feed();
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
  cover_c2 text,
  drawn jsonb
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
    b.cover_c2, b.drawn
  from ranked r
  join public.profiles p on p.id = r.user_id
  join public.books b on b.id = r.book_id
  where r.place = 1 and p.username is not null
  order by r.at desc, p.id, r.kind, b.id;
$$;

comment on function public.friends_feed() is
  'News from the signed-in reader''s friends, newest first: books added, wished for, rated and reviewed, one line per friend, kind and day.';
revoke all on function public.friends_feed()
  from public, anon, authenticated, service_role;
grant execute on function public.friends_feed() to authenticated;

drop function public.friends_books();
create function public.friends_books()
returns table (
  id uuid,
  title text,
  authors text[],
  cover_url text,
  cover_c1 text,
  cover_c2 text,
  drawn jsonb,
  added_at timestamptz
)
language sql
stable
security invoker
set search_path = ''
as $$
  select b.id, b.title, b.authors, b.cover_url, b.cover_c1, b.cover_c2, b.drawn,
    max(ub.created_at) as added_at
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
revoke all on function public.friends_books()
  from public, anon, authenticated, service_role;
grant execute on function public.friends_books() to authenticated;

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
      and not public.blocked_with(p.id)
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

comment on function public.wished_offers() is
  'Books on the signed-in reader''s wishlist that other readers offer for trade, each once with one owner, the condition of that copy and the number of other owners.';
revoke all on function public.wished_offers()
  from public, anon, authenticated, service_role;
grant execute on function public.wished_offers() to authenticated;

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
  drawn jsonb,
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
    c.cover_c2, c.drawn,
    c.story_owner_count::int,
    c.avg_rating::numeric,
    l.score,
    l.recommender_count
  from liked l
  join public.book_cards c on c.story_id = l.story_id and c.lead
  order by l.score desc, l.recommender_count desc, c.title, c.id;
$$;

comment on function public.recommended_books() is
  'Books the signed-in reader''s similar readers rated 4 or 5, not on the reader''s shelf, best first.';
revoke all on function public.recommended_books()
  from public, anon, authenticated, service_role;
grant execute on function public.recommended_books() to authenticated;

drop function public.similar_shelves(uuid[],integer);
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
  drawn jsonb,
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
    b.cover_c2, b.drawn,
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

comment on function public.similar_shelves(uuid[],integer) is
  'Shelves in miniature for "Similar taste": the books shared with the signed-in reader first.';
revoke all on function public.similar_shelves(uuid[],integer)
  from public, anon, authenticated, service_role;
grant execute on function public.similar_shelves(uuid[],integer) to authenticated;

drop function public.shelf_previews(uuid[],integer);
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
  drawn jsonb,
  pages int
)
language sql
stable
security invoker
set search_path = ''
as $$
  select s.user_id, b.id, b.slug, b.title, b.authors, b.cover_url, b.cover_c1, b.cover_c2, b.drawn, b.pages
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

comment on function public.shelf_previews(uuid[],integer) is
  'The newest books several readers own, for shelves in miniature.';
revoke all on function public.shelf_previews(uuid[],integer)
  from public, anon, authenticated, service_role;
grant execute on function public.shelf_previews(uuid[],integer) to anon, authenticated;

drop function public.genre_shelves(integer);
create function public.genre_shelves(size int default 40)
returns table (
  genre text,
  book_count int,
  id uuid,
  slug text,
  title text,
  authors text[],
  cover_url text,
  cover_c1 text,
  cover_c2 text,
  drawn jsonb,
  pages int
)
language sql
stable
security invoker
set search_path = ''
as $$
  with placed as (
    select
      g.genre,
      c.id,
      count(*) over (partition by g.genre) as books,
      row_number() over (
        partition by g.genre order by c.owner_count desc, c.title, c.id
      ) as place
    from public.book_cards c
    cross join lateral unnest(c.genres) as g(genre)
    where c.listed
  ),
  scale as (
    select least(1, least(greatest(size, 1), 60)::numeric / max(p.books)) as part from placed p
  )
  select
    p.genre,
    p.books::int,
    b.id,
    b.slug,
    b.title,
    b.authors,
    b.cover_url,
    b.cover_c1,
    b.cover_c2, b.drawn,
    b.pages
  from placed p
  cross join scale s
  join public.books b on b.id = p.id
  where p.place <= greatest(1, round(p.books * s.part))
  order by p.books desc, p.genre, p.place;
$$;

comment on function public.genre_shelves(integer) is
  'Genres with their number of listed books and the books to draw on each genre''s shelf, in proportion.';
revoke all on function public.genre_shelves(integer)
  from public, anon, authenticated, service_role;
grant execute on function public.genre_shelves(integer) to anon, authenticated;

drop function public.similar_books(uuid);
create function public.similar_books(book uuid)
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
    c.cover_c2, c.drawn,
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

comment on function public.similar_books(uuid) is
  'Listed books like this one: by the same author, then those sharing its rarer genres.';
revoke all on function public.similar_books(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.similar_books(uuid) to anon, authenticated;
