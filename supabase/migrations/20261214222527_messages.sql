-- Phase 10b: messages between readers, blocking, and live updates through Realtime.
--
--  * blocks: a reader blocks another. Only the blocker sees the row. Blocking deletes the
--    friendship (or friend request) between the two, ends their pending trade requests and
--    stops messages, friend requests and trade requests in both directions.
--  * messages: friends, and readers who share a trade request (any status), write to each
--    other (can_message). The sender may delete a message: its text goes, a marker stays.
--  * conversation_reads: how far a reader has read a conversation; the other reader sees it
--    ("Seen") and it drives the unread count.
--  * my_conversations(), unread_message_count(), mark_conversation_read(): what the pages use.
--  * Realtime: triggers broadcast small events to one private topic per reader,
--    'user:<id>'; a policy on realtime.messages lets a reader receive only their own topic.
--
-- RLS is on everywhere; every grant is explicit (see 20261210020738_service_role_grants.sql).

-- ---------------------------------------------------------------------------
-- blocks
-- ---------------------------------------------------------------------------

create table public.blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint blocks_not_self check (blocker_id <> blocked_id)
);

comment on table public.blocks is
  'Readers a reader has blocked. Visible to the blocker only; the blocked reader is not told.';

create index blocks_blocked_idx on public.blocks (blocked_id);

alter table public.blocks enable row level security;

create policy "Readers see whom they blocked"
  on public.blocks for select
  to authenticated
  using (blocker_id = (select auth.uid()));

create policy "Readers block as themselves"
  on public.blocks for insert
  to authenticated
  with check (blocker_id = (select auth.uid()));

create policy "Readers unblock"
  on public.blocks for delete
  to authenticated
  using (blocker_id = (select auth.uid()));

-- Whether the caller and another reader are blocked in either direction. Security definer,
-- because a reader cannot read blocks made against them; it only ever answers about the
-- caller's own pairs, so it reveals nothing about other readers.
create function public.blocked_with(other uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.blocks b
    where (b.blocker_id = auth.uid() and b.blocked_id = other)
       or (b.blocker_id = other and b.blocked_id = auth.uid())
  );
$$;

comment on function public.blocked_with(uuid) is
  'True when the signed-in reader blocked the other reader or was blocked by them.';

-- Blocking ends what the two readers had going: the friendship or friend request, and pending
-- trade requests (declined when the blocker owns the book, cancelled when the blocker asked).
create function public.blocks_apply()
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
  set status = case when t.owner_id = new.blocker_id then 'declined' else 'cancelled' end
  where t.status = 'pending'
    and (
      (t.owner_id = new.blocker_id and t.requester_id = new.blocked_id)
      or (t.requester_id = new.blocker_id and t.owner_id = new.blocked_id)
    );
  return null;
end;
$$;

create trigger blocks_applied after insert on public.blocks
  for each row execute function public.blocks_apply();

-- ---------------------------------------------------------------------------
-- 10a policies: no friend requests, trade requests or trade contacts across a block
-- ---------------------------------------------------------------------------

alter policy "Readers send friend requests as themselves"
  on public.friendships
  with check (
    requester_id = (select auth.uid())
    and status = 'pending'
    and not public.blocked_with(addressee_id)
  );

alter policy "Readers ask for books offered for trade"
  on public.trade_requests
  with check (
    requester_id = (select auth.uid())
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

alter policy "Readers and accepted trade partners read a contact"
  on public.trade_contacts
  using (
    user_id = (select auth.uid())
    or (
      exists (
        select 1 from public.trade_requests t
        where t.status = 'accepted'
          and (
            (t.requester_id = (select auth.uid()) and t.owner_id = trade_contacts.user_id)
            or (t.owner_id = (select auth.uid()) and t.requester_id = trade_contacts.user_id)
          )
      )
      and not public.blocked_with(trade_contacts.user_id)
    )
  );

-- ---------------------------------------------------------------------------
-- messages
-- ---------------------------------------------------------------------------

-- Whether the caller may write to another reader: not themself, no block either way, and an
-- accepted friendship or any trade request between the two. Security definer for the blocks.
create function public.can_message(other uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and other is not null
    and other <> auth.uid()
    and not public.blocked_with(other)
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

comment on function public.can_message(uuid) is
  'True when the signed-in reader may write to the other: friends or a trade request between them, and no block.';

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles (id) on delete cascade,
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  body text
    constraint messages_body_length check (char_length(body) <= 2000)
    constraint messages_body_not_blank check (body ~ '[^[:space:]]'),
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint messages_not_self check (sender_id <> recipient_id),
  -- a deleted message keeps no text
  constraint messages_body_or_deleted check ((body is null) = (deleted_at is not null))
);

comment on table public.messages is
  'Messages between two readers; visible to the two only. A deleted message keeps its place without text.';

-- a conversation is (sender, recipient) in both directions, newest first
create index messages_pair_idx on public.messages (sender_id, recipient_id, created_at desc);
create index messages_recipient_idx on public.messages (recipient_id, created_at desc);

-- deleting is the only change: the text goes, the time it went is the server's
create function public.messages_before_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.deleted_at is not null and old.deleted_at is null then
    new.deleted_at := now();
    new.body := null;
  end if;
  return new;
end;
$$;

create trigger messages_deleting before update on public.messages
  for each row execute function public.messages_before_update();

alter table public.messages enable row level security;

create policy "Readers see their own conversations"
  on public.messages for select
  to authenticated
  using ((select auth.uid()) in (sender_id, recipient_id));

create policy "Readers write to readers they may message"
  on public.messages for insert
  to authenticated
  with check (sender_id = (select auth.uid()) and public.can_message(recipient_id));

create policy "Senders delete their own messages"
  on public.messages for update
  to authenticated
  using (sender_id = (select auth.uid()) and deleted_at is null)
  with check (sender_id = (select auth.uid()) and deleted_at is not null);

-- ---------------------------------------------------------------------------
-- conversation_reads
-- ---------------------------------------------------------------------------

create table public.conversation_reads (
  user_id uuid not null references public.profiles (id) on delete cascade,
  other_id uuid not null references public.profiles (id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (user_id, other_id),
  constraint conversation_reads_not_self check (user_id <> other_id)
);

comment on table public.conversation_reads is
  'When a reader last read the conversation with another reader; the other reader sees it as "Seen".';

-- the time is always the server's, so nobody marks a conversation read in the future: clients
-- cannot insert read_at (column grants, so the default applies) and an update always sets now
create function public.conversation_reads_now()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.read_at := now();
  return new;
end;
$$;

create trigger conversation_reads_touch before update on public.conversation_reads
  for each row execute function public.conversation_reads_now();

alter table public.conversation_reads enable row level security;

create policy "Both readers see how far a conversation was read"
  on public.conversation_reads for select
  to authenticated
  using ((select auth.uid()) in (user_id, other_id));

create policy "Readers mark their own conversations read"
  on public.conversation_reads for insert
  to authenticated
  with check (user_id = (select auth.uid()));

create policy "Readers move their own read mark"
  on public.conversation_reads for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Marks the conversation with another reader read, if a message from them is newer than the
-- reader's mark (so opening an already read conversation broadcasts nothing).
create function public.mark_conversation_read(other uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  insert into public.conversation_reads (user_id, other_id)
  select auth.uid(), other
  where exists (
    select 1 from public.messages m
    where m.sender_id = other
      and m.recipient_id = auth.uid()
      and m.created_at > coalesce(
        (select r.read_at from public.conversation_reads r
         where r.user_id = auth.uid() and r.other_id = other),
        '-infinity'::timestamptz
      )
  )
  on conflict (user_id, other_id) do update set read_at = now();
end;
$$;

comment on function public.mark_conversation_read(uuid) is
  'Marks the signed-in reader''s conversation with the other reader read, when it has unread messages.';

-- ---------------------------------------------------------------------------
-- my_conversations(), unread_message_count()
-- ---------------------------------------------------------------------------

create function public.my_conversations()
returns table (
  id uuid,
  username text,
  display_name text,
  avatar_url text,
  last_body text,
  last_mine boolean,
  last_deleted boolean,
  last_at timestamptz,
  unread_count int,
  blocked boolean
)
language sql
stable
security invoker
set search_path = ''
as $$
  with mine as (
    select
      m.id,
      m.body,
      m.sender_id,
      m.created_at,
      m.deleted_at,
      case when m.sender_id = auth.uid() then m.recipient_id else m.sender_id end as other_id
    from public.messages m
    where auth.uid() in (m.sender_id, m.recipient_id)
  ),
  last as (
    select distinct on (x.other_id) x.*
    from mine x
    order by x.other_id, x.created_at desc, x.id desc
  ),
  unread as (
    select x.other_id, count(*)::int as n
    from mine x
    left join public.conversation_reads r on r.user_id = auth.uid() and r.other_id = x.other_id
    where x.sender_id = x.other_id
      and x.deleted_at is null
      and x.created_at > coalesce(r.read_at, '-infinity'::timestamptz)
    group by x.other_id
  )
  select
    p.id,
    p.username,
    p.display_name,
    p.avatar_url,
    l.body as last_body,
    l.sender_id = auth.uid() as last_mine,
    l.deleted_at is not null as last_deleted,
    l.created_at as last_at,
    coalesce(u.n, 0) as unread_count,
    exists (
      select 1 from public.blocks b where b.blocker_id = auth.uid() and b.blocked_id = p.id
    ) as blocked
  from last l
  join public.profiles p on p.id = l.other_id
  left join unread u on u.other_id = l.other_id
  where p.username is not null;
$$;

comment on function public.my_conversations() is
  'The signed-in reader''s conversations: the other reader, the last message and the unread count.';

create function public.unread_message_count()
returns int
language sql
stable
security invoker
set search_path = ''
as $$
  select count(*)::int
  from public.messages m
  left join public.conversation_reads r on r.user_id = auth.uid() and r.other_id = m.sender_id
  where m.recipient_id = auth.uid()
    and m.deleted_at is null
    and m.created_at > coalesce(r.read_at, '-infinity'::timestamptz);
$$;

comment on function public.unread_message_count() is
  'How many messages the signed-in reader has not read yet (the menu badge).';

-- ---------------------------------------------------------------------------
-- Realtime: one private broadcast topic per reader, 'user:<id>'
-- ---------------------------------------------------------------------------

-- Sends one event to a reader's topic. realtime.send never raises (it only warns), so a
-- broadcast that fails never undoes the change that caused it.
create function public.notify_reader(reader uuid, event text, payload jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  select realtime.send(payload, event, 'user:' || reader::text, true);
$$;

comment on function public.notify_reader(uuid, text, jsonb) is
  'Broadcasts an event to the reader''s private Realtime topic user:<id> (internal, triggers only).';

create function public.messages_broadcast()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  payload jsonb;
begin
  if tg_op = 'INSERT' then
    payload := jsonb_build_object(
      'id', new.id,
      'sender_id', new.sender_id,
      'recipient_id', new.recipient_id,
      'body', new.body,
      'created_at', new.created_at,
      'deleted_at', new.deleted_at
    );
    perform public.notify_reader(new.sender_id, 'message', payload);
    perform public.notify_reader(new.recipient_id, 'message', payload);
  elsif new.deleted_at is not null and old.deleted_at is null then
    payload := jsonb_build_object(
      'id', new.id,
      'sender_id', new.sender_id,
      'recipient_id', new.recipient_id,
      'deleted_at', new.deleted_at
    );
    perform public.notify_reader(new.sender_id, 'message_deleted', payload);
    perform public.notify_reader(new.recipient_id, 'message_deleted', payload);
  end if;
  return null;
end;
$$;

create trigger messages_broadcasted after insert or update on public.messages
  for each row execute function public.messages_broadcast();

create function public.conversation_reads_broadcast()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  payload jsonb := jsonb_build_object(
    'user_id', new.user_id,
    'other_id', new.other_id,
    'read_at', new.read_at
  );
begin
  perform public.notify_reader(new.user_id, 'read', payload);
  perform public.notify_reader(new.other_id, 'read', payload);
  return null;
end;
$$;

create trigger conversation_reads_broadcasted after insert or update on public.conversation_reads
  for each row execute function public.conversation_reads_broadcast();

-- friend and trade requests: both readers' menu counts may have changed
create function public.requests_broadcast()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  row_data jsonb := to_jsonb(coalesce(new, old));
  readers uuid[];
  reader uuid;
begin
  if tg_table_name = 'friendships' then
    readers := array[(row_data ->> 'requester_id')::uuid, (row_data ->> 'addressee_id')::uuid];
  else
    readers := array[(row_data ->> 'requester_id')::uuid, (row_data ->> 'owner_id')::uuid];
  end if;
  foreach reader in array readers loop
    perform public.notify_reader(reader, 'badges', jsonb_build_object('source', tg_table_name));
  end loop;
  return null;
end;
$$;

create trigger friendships_broadcasted after insert or update or delete on public.friendships
  for each row execute function public.requests_broadcast();

create trigger trade_requests_broadcasted after insert or update on public.trade_requests
  for each row execute function public.requests_broadcast();

-- A signed-in reader may receive broadcasts on their own topic only. There is no insert
-- policy, so clients cannot broadcast (or use presence); only the triggers above send.
create policy "Readers receive their own live updates"
  on realtime.messages for select
  to authenticated
  using (
    realtime.messages.extension = 'broadcast'
    and (select realtime.topic()) = 'user:' || (select auth.uid())::text
  );

-- ---------------------------------------------------------------------------
-- privileges
-- ---------------------------------------------------------------------------

revoke all on public.blocks, public.messages, public.conversation_reads
  from anon, authenticated, service_role;

grant select, delete on public.blocks to authenticated;
grant insert (blocker_id, blocked_id) on public.blocks to authenticated;

grant select on public.messages to authenticated;
grant insert (sender_id, recipient_id, body) on public.messages to authenticated;
grant update (deleted_at) on public.messages to authenticated;

grant select on public.conversation_reads to authenticated;
grant insert (user_id, other_id) on public.conversation_reads to authenticated;
grant update (read_at) on public.conversation_reads to authenticated;

-- functions are executable by PUBLIC by default
revoke all on function public.blocked_with(uuid) from public, anon, authenticated, service_role;
grant execute on function public.blocked_with(uuid) to authenticated;

revoke all on function public.can_message(uuid) from public, anon, authenticated, service_role;
grant execute on function public.can_message(uuid) to authenticated;

revoke all on function public.mark_conversation_read(uuid) from public, anon, authenticated, service_role;
grant execute on function public.mark_conversation_read(uuid) to authenticated;

revoke all on function public.my_conversations() from public, anon, authenticated, service_role;
grant execute on function public.my_conversations() to authenticated;

revoke all on function public.unread_message_count() from public, anon, authenticated, service_role;
grant execute on function public.unread_message_count() to authenticated;

-- internal: only the triggers (running as the owner) call these
revoke all on function public.notify_reader(uuid, text, jsonb) from public, anon, authenticated, service_role;
revoke all on function public.blocks_apply() from public, anon, authenticated, service_role;
revoke all on function public.messages_before_update() from public, anon, authenticated, service_role;
revoke all on function public.conversation_reads_now() from public, anon, authenticated, service_role;
revoke all on function public.messages_broadcast() from public, anon, authenticated, service_role;
revoke all on function public.conversation_reads_broadcast() from public, anon, authenticated, service_role;
revoke all on function public.requests_broadcast() from public, anon, authenticated, service_role;
