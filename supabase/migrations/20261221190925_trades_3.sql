-- Feedback group 2 (menu and trades): what a reader gives in return is always said, and a trade
-- that did not happen is ended with a reason.
--  * trade_requests.gift: the book goes for nothing in return. On a request the requester asks
--    for it as a gift ("Molim kao poklon"); on an owner's offer the owner gives it away
--    ("Poklanjam"). A request now offers a book or is a gift; it is never empty.
--  * A request may offer any book the requester owns, once its condition is known (it was a
--    book marked for trade only).
--  * An owner's offer may ask for one of the other reader's books marked for trade
--    (offered_book_id). An offer that is neither a gift nor names a book lets the other reader
--    choose one of their own books when they answer (offered_book_id is set then, answered_at
--    records it); the owner then accepts or declines that choice.
--  * Status 'failed': either side of an accepted trade that has not confirmed it themself says
--    it did not happen, with a reason (failed_reason, failed_note for "other"). It ends the trade
--    for both, also when the other side had confirmed it already; nothing moves back.
--  * A trigger allows only these changes from clients, because a policy cannot compare the old
--    row with the new one.

-- ---------------------------------------------------------------------------
-- columns
-- ---------------------------------------------------------------------------

alter table public.trade_requests
  add column gift boolean not null default false,
  add column answered_at timestamptz,
  add column failed_by uuid,
  add column failed_reason text,
  add column failed_note text;

comment on column public.trade_requests.gift is
  'Nothing goes back for the book: the requester asked for it as a gift, or the owner gives it away.';
comment on column public.trade_requests.answered_at is
  'When the requester answered an owner''s offer by choosing the book they give (set by a trigger).';
comment on column public.trade_requests.failed_by is
  'The reader who said an accepted trade did not happen (set by a trigger).';
comment on column public.trade_requests.failed_reason is
  'Why the trade did not happen: condition, wrong_book, no_show, quit or other.';
comment on column public.trade_requests.failed_note is
  'The reader''s own words when the reason is other (1-200 characters).';

-- Requests and offers from before asked for nothing in return: a request without a book reached
-- the owner as "nothing, a gift", and an owner's offer asked for nothing. Both are gifts now. The
-- live update to both readers is left out: nothing they see changes.
alter table public.trade_requests disable trigger trade_requests_broadcasted;
update public.trade_requests set gift = true where offered_book_id is null;
alter table public.trade_requests enable trigger trade_requests_broadcasted;

-- ---------------------------------------------------------------------------
-- constraints
-- ---------------------------------------------------------------------------

alter table public.trade_requests drop constraint trade_requests_owner_offer_alone;

alter table public.trade_requests
  add constraint trade_requests_gift_alone check (not gift or offered_book_id is null),
  add constraint trade_requests_request_says_return
    check (initiator = 'owner' or gift or offered_book_id is not null),
  add constraint trade_requests_answer_names_book
    check (answered_at is null or (initiator = 'owner' and not gift and offered_book_id is not null));

alter table public.trade_requests drop constraint trade_requests_status_values;
alter table public.trade_requests add constraint trade_requests_status_values
  check (status in ('pending', 'accepted', 'declined', 'cancelled', 'completed', 'failed'));

-- a trade that did not happen may have been confirmed by the other side already
alter table public.trade_requests drop constraint trade_requests_done_when_accepted;
alter table public.trade_requests add constraint trade_requests_done_when_accepted
  check (
    (owner_done_at is null and requester_done_at is null)
    or status in ('accepted', 'completed', 'failed')
  );

alter table public.trade_requests
  add constraint trade_requests_failed_says_who_and_why
    check (
      (status = 'failed') = (failed_by is not null)
      and (status = 'failed') = (failed_reason is not null)
    ),
  add constraint trade_requests_failed_by_side check (failed_by in (requester_id, owner_id)),
  add constraint trade_requests_failed_reason_values
    check (failed_reason in ('condition', 'wrong_book', 'no_show', 'quit', 'other')),
  add constraint trade_requests_failed_note_for_other
    check (case when failed_reason = 'other' then failed_note is not null else failed_note is null end),
  add constraint trade_requests_failed_note_length
    check (char_length(failed_note) <= 200 and btrim(failed_note) <> '');

-- ---------------------------------------------------------------------------
-- the changes clients may make
-- ---------------------------------------------------------------------------

create function public.trade_requests_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- the database's own functions (complete_trade, blocking) run as their owner
  if current_user <> 'authenticated' then
    return new;
  end if;

  if new.offered_book_id is distinct from old.offered_book_id then
    -- the requester names the book they give, once, in answer to an owner's open offer
    if old.status <> 'pending' or new.status <> 'pending' or old.initiator <> 'owner'
       or old.gift or old.offered_book_id is not null or old.answered_at is not null
       or old.requester_id is distinct from auth.uid() then
      raise exception 'the book in return is chosen once, in answer to an owner''s offer'
        using errcode = '42501';
    end if;
    new.answered_at := now();
  elsif new.status is distinct from old.status then
    if not (
      (old.status = 'pending' and new.status in ('accepted', 'declined', 'cancelled'))
      or (old.status = 'accepted' and new.status = 'failed')
    ) then
      raise exception 'a trade request cannot go from % to %', old.status, new.status
        using errcode = '42501';
    end if;
    if new.status = 'failed' then
      new.failed_by := auth.uid();
    end if;
  elsif new.failed_reason is distinct from old.failed_reason
     or new.failed_note is distinct from old.failed_note then
    raise exception 'a reason belongs to a trade that did not happen' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger trade_requests_guarded before update on public.trade_requests
  for each row execute function public.trade_requests_guard();

-- ---------------------------------------------------------------------------
-- policies
-- ---------------------------------------------------------------------------

-- a request offers any book the requester owns (its condition known), or asks for a gift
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
      gift
      or exists (
        select 1 from public.user_books ub
        where ub.user_id = (select auth.uid()) and ub.book_id = offered_book_id
          and ub.status = 'owned' and ub.condition is not null
      )
    )
  );

-- an owner's offer is a gift, asks for one of the other reader's trade books, or lets them choose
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
      where ub.user_id = requester_id and ub.book_id = trade_requests.book_id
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

drop policy "Readers answer trade requests made to them" on public.trade_requests;
drop policy "Readers cancel the trade requests they made" on public.trade_requests;

-- The reader a request or an offer was made to accepts it once what goes back is settled (a
-- book, or a gift), answers an offer that lets them choose with a book of their own, and may
-- decline at any time while it is open, also after answering.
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
    (
      (initiator = 'requester' and owner_id = (select auth.uid()))
      or (initiator = 'owner' and requester_id = (select auth.uid()))
    )
    and (
      status = 'declined'
      or (
        status = 'accepted' and answered_at is null
        and (initiator = 'requester' or gift or offered_book_id is not null)
      )
      or (
        status = 'pending' and initiator = 'owner' and answered_at is not null
        and exists (
          select 1 from public.user_books ub
          where ub.user_id = (select auth.uid()) and ub.book_id = offered_book_id
            and ub.status = 'owned' and ub.condition is not null
        )
      )
    )
  );

-- the owner accepts or declines the book the other reader chose in answer to their offer
create policy "Owners confirm the book chosen for their offer"
  on public.trade_requests for update
  to authenticated
  using (
    status = 'pending' and initiator = 'owner' and answered_at is not null
    and owner_id = (select auth.uid())
  )
  with check (
    status in ('accepted', 'declined') and initiator = 'owner' and answered_at is not null
    and owner_id = (select auth.uid())
  );

-- the reader who started a request takes it back while nobody has answered it
create policy "Readers cancel the trade requests they made"
  on public.trade_requests for update
  to authenticated
  using (
    status = 'pending' and answered_at is null
    and (
      (initiator = 'requester' and requester_id = (select auth.uid()))
      or (initiator = 'owner' and owner_id = (select auth.uid()))
    )
  )
  with check (
    status = 'cancelled' and answered_at is null
    and (
      (initiator = 'requester' and requester_id = (select auth.uid()))
      or (initiator = 'owner' and owner_id = (select auth.uid()))
    )
  );

-- either side of an accepted trade who has not confirmed it says it did not happen
create policy "Readers report that an accepted trade did not happen"
  on public.trade_requests for update
  to authenticated
  using (
    status = 'accepted'
    and (
      (owner_id = (select auth.uid()) and owner_done_at is null)
      or (requester_id = (select auth.uid()) and requester_done_at is null)
    )
  )
  with check (
    status = 'failed'
    and failed_by = (select auth.uid())
    and (
      (owner_id = (select auth.uid()) and owner_done_at is null)
      or (requester_id = (select auth.uid()) and requester_done_at is null)
    )
  );

-- ---------------------------------------------------------------------------
-- complete_trade(): as in trades_2, but the caller's given copy also closes the owners' offers
-- that ask for it or that the caller answered with it
-- ---------------------------------------------------------------------------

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

-- ---------------------------------------------------------------------------
-- trade_cards: + gift, whether an offer was answered and why a trade did not happen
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
  oc.condition as offered_condition,
  t.gift,
  t.answered_at is not null as answered,
  t.failed_by = auth.uid() as failed_by_me,
  t.failed_reason,
  t.failed_note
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

comment on view public.trade_cards is
  'The signed-in reader''s trade requests (received or sent) with books, the other reader, both confirmations, the gift and answer, why a trade did not happen and, once accepted, their contact.';

-- ---------------------------------------------------------------------------
-- privileges
-- ---------------------------------------------------------------------------

revoke all on public.trade_cards from anon, authenticated, service_role;
grant select on public.trade_cards to authenticated;

grant insert (gift) on public.trade_requests to authenticated;
grant update (offered_book_id, failed_reason, failed_note) on public.trade_requests to authenticated;

revoke all on function public.trade_requests_guard() from public, anon, authenticated, service_role;
