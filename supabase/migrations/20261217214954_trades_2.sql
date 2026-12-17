-- Improvements group 5 (trades 2): owners offer books to readers who want them, and a trade
-- is finished by both readers, each confirming for themself.
--  * trade_requests.initiator: 'requester' (a reader asks an owner for a book offered for
--    trade, as before) or 'owner' (an owner offers a book they own to a reader who has it on
--    their wishlist). The columns keep their meaning: owner_id gives book_id, requester_id
--    receives it and may give offered_book_id in return. The side that did not start a
--    request answers it (accept / decline); the side that started it may cancel it.
--  * complete_trade(): on an accepted request each reader confirms "the trade is done". It
--    changes only the caller's own shelf (the book they gave leaves it, the book they got
--    arrives as owned) and records their confirmation; once both confirmed, the status is
--    'completed'. Clients cannot write the confirmation columns themselves.
--  * Trade contacts stay readable after a trade is completed.

-- ---------------------------------------------------------------------------
-- trade_requests: initiator, confirmations, 'completed'
-- ---------------------------------------------------------------------------

alter table public.trade_requests
  add column initiator text not null default 'requester'
    constraint trade_requests_initiator_values check (initiator in ('requester', 'owner')),
  add column owner_done_at timestamptz,
  add column requester_done_at timestamptz;

alter table public.trade_requests drop constraint trade_requests_status_values;
alter table public.trade_requests add constraint trade_requests_status_values
  check (status in ('pending', 'accepted', 'declined', 'cancelled', 'completed'));

-- an owner's offer asks for nothing in return (the note can say what they would like)
alter table public.trade_requests add constraint trade_requests_owner_offer_alone
  check (initiator = 'requester' or offered_book_id is null);

-- only an accepted trade can be confirmed as done
alter table public.trade_requests add constraint trade_requests_done_when_accepted
  check (
    (owner_done_at is null and requester_done_at is null)
    or status in ('accepted', 'completed')
  );

comment on column public.trade_requests.initiator is
  'Who started the request: requester (asked the owner) or owner (offered the book to a reader who wants it).';
comment on column public.trade_requests.owner_done_at is
  'When the owner confirmed the trade was done (set by complete_trade only).';
comment on column public.trade_requests.requester_done_at is
  'When the requester confirmed the trade was done (set by complete_trade only).';

-- responded_at keeps the time of the answer; completing a trade does not move it
create or replace function public.trade_requests_responded_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.responded_at := null;
  elsif old.status = 'pending' and new.status <> 'pending' then
    new.responded_at := now();
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- policies
-- ---------------------------------------------------------------------------

alter policy "Readers ask for books offered for trade"
  on public.trade_requests
  with check (
    requester_id = (select auth.uid())
    and initiator = 'requester'
    and status = 'pending'
    and not public.blocked_with(owner_id)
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

create policy "Owners offer books to readers who want them"
  on public.trade_requests for insert
  to authenticated
  with check (
    owner_id = (select auth.uid())
    and initiator = 'owner'
    and status = 'pending'
    and offered_book_id is null
    and not public.blocked_with(requester_id)
    and exists (
      select 1 from public.user_books ub
      where ub.user_id = (select auth.uid()) and ub.book_id = trade_requests.book_id
        and ub.status = 'owned'
    )
    and exists (
      select 1 from public.user_books ub
      where ub.user_id = requester_id and ub.book_id = trade_requests.book_id
        and ub.status = 'wishlist'
    )
  );

drop policy "Owners answer trade requests" on public.trade_requests;
drop policy "Requesters cancel their trade requests" on public.trade_requests;

create policy "Readers answer trade requests made to them"
  on public.trade_requests for update
  to authenticated
  using (
    status = 'pending'
    and (
      (initiator = 'requester' and owner_id = (select auth.uid()))
      or (initiator = 'owner' and requester_id = (select auth.uid()))
    )
  )
  with check (
    status in ('accepted', 'declined')
    and (
      (initiator = 'requester' and owner_id = (select auth.uid()))
      or (initiator = 'owner' and requester_id = (select auth.uid()))
    )
  );

create policy "Readers cancel the trade requests they made"
  on public.trade_requests for update
  to authenticated
  using (
    status = 'pending'
    and (
      (initiator = 'requester' and requester_id = (select auth.uid()))
      or (initiator = 'owner' and owner_id = (select auth.uid()))
    )
  )
  with check (
    status = 'cancelled'
    and (
      (initiator = 'requester' and requester_id = (select auth.uid()))
      or (initiator = 'owner' and owner_id = (select auth.uid()))
    )
  );

alter policy "Readers and accepted trade partners read a contact"
  on public.trade_contacts
  using (
    user_id = (select auth.uid())
    or (
      exists (
        select 1 from public.trade_requests t
        where t.status in ('accepted', 'completed')
          and (
            (t.requester_id = (select auth.uid()) and t.owner_id = trade_contacts.user_id)
            or (t.owner_id = (select auth.uid()) and t.requester_id = trade_contacts.user_id)
          )
      )
      and not public.blocked_with(trade_contacts.user_id)
    )
  );

-- ---------------------------------------------------------------------------
-- blocking: the answering side declines, the side that started cancels
-- ---------------------------------------------------------------------------

create or replace function public.blocks_apply()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.friendships f
  where (f.requester_id = new.blocker_id and f.addressee_id = new.blocked_id)
     or (f.requester_id = new.blocked_id and f.addressee_id = new.blocker_id);

  update public.trade_requests t
  set status = case
    when (t.initiator = 'requester' and t.owner_id = new.blocker_id)
      or (t.initiator = 'owner' and t.requester_id = new.blocker_id) then 'declined'
    else 'cancelled'
  end
  where t.status = 'pending'
    and (
      (t.owner_id = new.blocker_id and t.requester_id = new.blocked_id)
      or (t.requester_id = new.blocker_id and t.owner_id = new.blocked_id)
    );
  return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- complete_trade(): one reader confirms an accepted trade and updates their own shelf
-- ---------------------------------------------------------------------------

create function public.complete_trade(trade uuid)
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
    set status = 'cancelled'
    where r.id <> trade and r.status = 'pending' and r.requester_id = me
      and r.initiator = 'requester' and r.offered_book_id = gives;
  end if;

  if receives is not null then
    insert into public.user_books (user_id, book_id, status)
    values (me, receives, 'owned')
    on conflict (user_id, book_id) do update set status = 'owned'
      where public.user_books.status = 'wishlist';

    -- the caller has the book now: close their other open requests and offers for it
    update public.trade_requests r
    set status = case when r.initiator = 'owner' then 'declined' else 'cancelled' end
    where r.id <> trade and r.status = 'pending' and r.requester_id = me and r.book_id = receives;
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

comment on function public.complete_trade(uuid) is
  'The signed-in reader confirms an accepted trade is done: the book they gave leaves their shelf, the book they got arrives as owned. Completed once both confirmed.';

-- ---------------------------------------------------------------------------
-- trade_cards: direction by who started the request, the caller's role and confirmations
-- ---------------------------------------------------------------------------

drop view public.trade_cards;

create view public.trade_cards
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
  c.contact as other_contact
from public.trade_requests t
join public.books b on b.id = t.book_id
left join public.books o on o.id = t.offered_book_id
join public.profiles p
  on p.id = case when t.owner_id = auth.uid() then t.requester_id else t.owner_id end
left join public.trade_contacts c
  on c.user_id = p.id and t.status in ('accepted', 'completed');

comment on view public.trade_cards is
  'The signed-in reader''s trade requests (received or sent) with books, the other reader, both confirmations and, once accepted, their contact.';

-- ---------------------------------------------------------------------------
-- privileges
-- ---------------------------------------------------------------------------

revoke all on public.trade_cards from anon, authenticated, service_role;
grant select on public.trade_cards to authenticated;

grant insert (initiator) on public.trade_requests to authenticated;

revoke all on function public.complete_trade(uuid) from public, anon, authenticated, service_role;
grant execute on function public.complete_trade(uuid) to authenticated;
