-- Phase 10a: friends, trade requests and recommendations.
--
--  * friendships: a request from one reader to another, pending until the addressee accepts.
--    Only the two readers see the row. Declining, withdrawing and unfriending delete it
--    (no "blocked" status yet).
--  * trade_requests: a reader asks for a book its owner offers for trade, optionally offering
--    one of their own trade books in return. The owner accepts or declines, the requester can
--    cancel while it is pending. Rows are never deleted (history).
--  * trade_contacts: free text ("Instagram @x") that only the reader and their accepted trade
--    partners can read. A separate table, because every profiles column is public.
--  * my_connections(), trade_cards, recommended_books(): what the pages list.
--
-- RLS is on everywhere; every grant is explicit (see 20261210020738_service_role_grants.sql).

-- ---------------------------------------------------------------------------
-- friendships
-- ---------------------------------------------------------------------------

create table public.friendships (
  requester_id uuid not null references public.profiles (id) on delete cascade,
  addressee_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'pending'
    constraint friendships_status_values check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  primary key (requester_id, addressee_id),
  constraint friendships_not_self check (requester_id <> addressee_id)
);

comment on table public.friendships is
  'Friend requests and friendships; pending until the addressee accepts. Visible to the two readers only.';

-- one row per pair, whoever asked first
create unique index friendships_pair_key on public.friendships
  (least(requester_id, addressee_id), greatest(requester_id, addressee_id));
create index friendships_addressee_idx on public.friendships (addressee_id);

create function public.friendships_accepted_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- clients always insert pending rows (column grants); only the seed inserts accepted ones
  if tg_op = 'INSERT' then
    new.accepted_at := case when new.status = 'accepted' then coalesce(new.accepted_at, now()) end;
  elsif new.status = 'accepted' and old.status <> 'accepted' then
    new.accepted_at := now();
  end if;
  return new;
end;
$$;

create trigger friendships_accepted before insert or update on public.friendships
  for each row execute function public.friendships_accepted_at();

alter table public.friendships enable row level security;

create policy "Readers see their own friendships"
  on public.friendships for select
  to authenticated
  using ((select auth.uid()) in (requester_id, addressee_id));

create policy "Readers send friend requests as themselves"
  on public.friendships for insert
  to authenticated
  with check (requester_id = (select auth.uid()) and status = 'pending');

create policy "Addressees accept friend requests"
  on public.friendships for update
  to authenticated
  using (addressee_id = (select auth.uid()) and status = 'pending')
  with check (addressee_id = (select auth.uid()) and status = 'accepted');

create policy "Either reader ends a friendship or request"
  on public.friendships for delete
  to authenticated
  using ((select auth.uid()) in (requester_id, addressee_id));

-- ---------------------------------------------------------------------------
-- trade_requests
-- ---------------------------------------------------------------------------

create table public.trade_requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles (id) on delete cascade,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  book_id uuid not null references public.books (id) on delete cascade,
  offered_book_id uuid references public.books (id) on delete set null,
  note text
    constraint trade_requests_note_length check (char_length(note) <= 500)
    constraint trade_requests_note_not_blank check (btrim(note) <> ''),
  status text not null default 'pending'
    constraint trade_requests_status_values
      check (status in ('pending', 'accepted', 'declined', 'cancelled')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  constraint trade_requests_not_self check (requester_id <> owner_id),
  constraint trade_requests_offer_differs check (offered_book_id <> book_id)
);

comment on table public.trade_requests is
  'A reader asks an owner for a book offered for trade; visible to the two readers only.';

-- one open request per reader, owner and book
create unique index trade_requests_pending_key on public.trade_requests (requester_id, owner_id, book_id)
  where status = 'pending';
create index trade_requests_owner_idx on public.trade_requests (owner_id, created_at desc);
create index trade_requests_requester_idx on public.trade_requests (requester_id, created_at desc);
create index trade_requests_book_idx on public.trade_requests (book_id);

create function public.trade_requests_responded_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.responded_at := null;
  elsif new.status <> old.status then
    new.responded_at := now();
  end if;
  return new;
end;
$$;

create trigger trade_requests_responded before insert or update on public.trade_requests
  for each row execute function public.trade_requests_responded_at();

alter table public.trade_requests enable row level security;

create policy "Readers see their own trade requests"
  on public.trade_requests for select
  to authenticated
  using ((select auth.uid()) in (requester_id, owner_id));

create policy "Readers ask for books offered for trade"
  on public.trade_requests for insert
  to authenticated
  with check (
    requester_id = (select auth.uid())
    and status = 'pending'
    and exists (
      select 1 from public.user_books ub
      where ub.user_id = owner_id and ub.book_id = trade_requests.book_id
        and ub.status = 'owned' and ub.available_for_trade
    )
    and (
      offered_book_id is null
      or exists (
        select 1 from public.user_books ub
        where ub.user_id = (select auth.uid()) and ub.book_id = offered_book_id
          and ub.status = 'owned' and ub.available_for_trade
      )
    )
  );

create policy "Owners answer trade requests"
  on public.trade_requests for update
  to authenticated
  using (owner_id = (select auth.uid()) and status = 'pending')
  with check (owner_id = (select auth.uid()) and status in ('accepted', 'declined'));

create policy "Requesters cancel their trade requests"
  on public.trade_requests for update
  to authenticated
  using (requester_id = (select auth.uid()) and status = 'pending')
  with check (requester_id = (select auth.uid()) and status = 'cancelled');

-- ---------------------------------------------------------------------------
-- trade_contacts
-- ---------------------------------------------------------------------------

create table public.trade_contacts (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  contact text not null
    constraint trade_contacts_contact_length check (char_length(contact) <= 200)
    constraint trade_contacts_contact_not_blank check (btrim(contact) <> ''),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.trade_contacts is
  'How to reach a reader about a trade; readable by the reader and their accepted trade partners.';

create trigger trade_contacts_touch before insert or update on public.trade_contacts
  for each row execute function public.touch_timestamps();

alter table public.trade_contacts enable row level security;

create policy "Readers and accepted trade partners read a contact"
  on public.trade_contacts for select
  to authenticated
  using (
    user_id = (select auth.uid())
    or exists (
      select 1 from public.trade_requests t
      where t.status = 'accepted'
        and (
          (t.requester_id = (select auth.uid()) and t.owner_id = trade_contacts.user_id)
          or (t.owner_id = (select auth.uid()) and t.requester_id = trade_contacts.user_id)
        )
    )
  );

create policy "Readers add their own contact"
  on public.trade_contacts for insert
  to authenticated
  with check (user_id = (select auth.uid()));

create policy "Readers change their own contact"
  on public.trade_contacts for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "Readers remove their own contact"
  on public.trade_contacts for delete
  to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- my_connections(): the caller's friends and requests, with the other reader's card
-- ---------------------------------------------------------------------------

create function public.my_connections()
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
    select ub.book_id from public.user_books ub where ub.user_id = auth.uid()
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
    (select count(*)::int from public.user_books ub
     where ub.user_id = p.id and ub.book_id in (select m.book_id from mine m)) as shared_count,
    l.since
  from links l
  join public.profiles p on p.id = l.other_id
  where p.username is not null;
$$;

comment on function public.my_connections() is
  'The signed-in reader''s friends (relation friend) and requests (incoming, sent), with counts.';

-- ---------------------------------------------------------------------------
-- trade_cards: a request with both books, the other reader and their contact
-- ---------------------------------------------------------------------------

create view public.trade_cards
with (security_invoker = true)
as
select
  t.id,
  t.status,
  t.note,
  t.created_at,
  t.responded_at,
  case when t.owner_id = auth.uid() then 'received' else 'sent' end as direction,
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
  c.contact as other_contact
from public.trade_requests t
join public.books b on b.id = t.book_id
left join public.books o on o.id = t.offered_book_id
join public.profiles p
  on p.id = case when t.owner_id = auth.uid() then t.requester_id else t.owner_id end
left join public.trade_contacts c on c.user_id = p.id and t.status = 'accepted';

comment on view public.trade_cards is
  'The signed-in reader''s trade requests (received or sent) with books, the other reader and, once accepted, their contact.';

-- ---------------------------------------------------------------------------
-- recommended_books(): what readers of similar taste liked that the caller has not shelved
--
--   peers = the caller's 20 best similar_readers()
--   score = sum over peers who rated the book 4 or 5 of match * (rating - 3)
--
-- Books on the caller's shelf (any status) or rated by the caller are left out.
-- ---------------------------------------------------------------------------

create function public.recommended_books()
returns table (
  id uuid,
  slug text,
  title text,
  authors text[],
  cover_url text,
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
    select r.book_id, p.match, r.rating
    from public.reviews r
    join peers p on p.id = r.user_id
    where r.rating >= 4
  )
  select
    b.id,
    b.slug,
    b.title,
    b.authors,
    b.cover_url,
    sum(l.match * (l.rating - 3))::int as score,
    count(*)::int as recommender_count
  from liked l
  join public.books b on b.id = l.book_id
  where not exists (
      select 1 from public.user_books ub where ub.user_id = auth.uid() and ub.book_id = l.book_id
    )
    and not exists (
      select 1 from public.reviews r where r.user_id = auth.uid() and r.book_id = l.book_id
    )
  group by b.id
  order by score desc, recommender_count desc, b.title, b.id;
$$;

comment on function public.recommended_books() is
  'Books the signed-in reader''s similar readers rated 4 or 5, not on the reader''s shelf, best first.';

-- ---------------------------------------------------------------------------
-- privileges
-- ---------------------------------------------------------------------------

revoke all on public.friendships, public.trade_requests, public.trade_contacts, public.trade_cards
  from anon, authenticated, service_role;

grant select, delete on public.friendships to authenticated;
grant insert (requester_id, addressee_id) on public.friendships to authenticated;
grant update (status) on public.friendships to authenticated;

grant select on public.trade_requests to authenticated;
grant insert (requester_id, owner_id, book_id, offered_book_id, note) on public.trade_requests to authenticated;
grant update (status) on public.trade_requests to authenticated;

grant select, delete on public.trade_contacts to authenticated;
grant insert (user_id, contact) on public.trade_contacts to authenticated;
-- user_id too, so an upsert (insert ... on conflict do update) works; the policy keeps it the caller's
grant update (user_id, contact) on public.trade_contacts to authenticated;

grant select on public.trade_cards to authenticated;

-- functions are executable by PUBLIC by default
revoke all on function public.my_connections() from public, anon, authenticated, service_role;
grant execute on function public.my_connections() to authenticated;

revoke all on function public.recommended_books() from public, anon, authenticated, service_role;
grant execute on function public.recommended_books() to authenticated;

revoke all on function public.friendships_accepted_at() from public, anon, authenticated, service_role;
revoke all on function public.trade_requests_responded_at() from public, anon, authenticated, service_role;
