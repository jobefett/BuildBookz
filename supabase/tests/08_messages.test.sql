-- Phase 10b: messages, conversation_reads, blocks, can_message(), my_conversations(),
-- unread_message_count(), mark_conversation_read() and the Realtime broadcasts.
-- Readers from the seed: Boban ...0001, Ana ...0002, Marko ...0003, Jelena ...0004,
-- Nikola ...0005, Milica ...0006.
-- Seeded: Boban-Marko friends (Marko's last message unread by Boban), Boban-Nikola accepted
-- trade, Jelena -> Boban pending trade (one message deleted, one unread), Nikola -> Boban
-- pending friend request, Ana blocked Nikola.
begin;
select plan(58);

-- ---------------------------------------------------------------------------
-- privileges
-- ---------------------------------------------------------------------------
select ok(
  not has_table_privilege('anon', 'public.messages', 'select')
  and not has_table_privilege('anon', 'public.conversation_reads', 'select')
  and not has_table_privilege('anon', 'public.blocks', 'select'),
  'guests have no access to messages, read marks or blocks');
select ok(
  not has_table_privilege('service_role', 'public.messages', 'select')
  and not has_table_privilege('service_role', 'public.conversation_reads', 'select')
  and not has_table_privilege('service_role', 'public.blocks', 'select'),
  'service_role gets no privileges it does not need');
select ok(
  not has_function_privilege('anon', 'public.can_message(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.my_conversations()', 'execute')
  and not has_function_privilege('anon', 'public.unread_message_count()', 'execute')
  and not has_function_privilege('anon', 'public.mark_conversation_read(uuid)', 'execute'),
  'guests cannot call the message functions');
select ok(
  to_regprocedure('public.blocked_with(uuid)') is null
  and to_regprocedure('private.blocked_with(uuid)') is not null
  and not has_schema_privilege('anon', 'private', 'usage')
  and not has_schema_privilege('authenticated', 'private', 'create'),
  'blocked_with() is for the policies, not for the API');
select ok(
  not has_function_privilege('authenticated', 'public.notify_reader(uuid, text, jsonb)', 'execute'),
  'readers cannot broadcast through notify_reader()');
select ok(
  not has_column_privilege('authenticated', 'public.messages', 'created_at', 'insert')
  and not has_column_privilege('authenticated', 'public.messages', 'deleted_at', 'insert')
  and not has_column_privilege('authenticated', 'public.messages', 'body', 'update')
  and not has_column_privilege('authenticated', 'public.conversation_reads', 'read_at', 'insert'),
  'clients cannot date a message, edit its text or choose a read time');

-- ---------------------------------------------------------------------------
-- who may write: Boban
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}', true);

select ok(public.can_message('00000000-0000-4000-8000-000000000003'), 'friends may write to each other');
select ok(public.can_message('00000000-0000-4000-8000-000000000004'), 'a pending trade request lets the two write');
select ok(public.can_message('00000000-0000-4000-8000-000000000005'), 'an accepted trade request lets the two write');
select ok(not public.can_message('00000000-0000-4000-8000-000000000006'), 'strangers may not write');
select ok(not public.can_message('00000000-0000-4000-8000-000000000001'), 'nobody writes to themselves');

select is((select count(*)::int from public.messages), 8, 'Boban sees his seeded conversations');
select lives_ok(
  $$ insert into public.messages (sender_id, recipient_id, body) values
     ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000003', 'pgTAP poruka Marku') $$,
  'Boban writes to his friend Marko');
select lives_ok(
  $$ insert into public.messages (sender_id, recipient_id, body) values
     ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000004', 'pgTAP poruka Jeleni') $$,
  'Boban writes to Jelena, who asked him for a trade');
select throws_ok(
  $$ insert into public.messages (sender_id, recipient_id, body) values
     ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000006', 'Zdravo') $$,
  '42501', null, 'Boban cannot write to Milica, a stranger');
select throws_ok(
  $$ insert into public.messages (sender_id, recipient_id, body) values
     ('00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000001', 'Lažna poruka') $$,
  '42501', null, 'nobody writes in someone else''s name');
select throws_ok(
  $$ insert into public.messages (sender_id, recipient_id, body) values
     ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', 'Sebi') $$,
  '42501', null, 'nobody writes to themselves');
select throws_ok(
  $$ insert into public.messages (sender_id, recipient_id, body) values
     ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000003', e' \n\t ') $$,
  '23514', null, 'a message is never blank');
select throws_ok(
  $$ insert into public.messages (sender_id, recipient_id, body) values
     ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000003', repeat('a', 2001)) $$,
  '23514', null, 'a message has at most 2000 characters');

-- ---------------------------------------------------------------------------
-- deleting: only the sender, only the text goes
-- ---------------------------------------------------------------------------
select throws_ok(
  $$ update public.messages set body = 'Izmenjeno' where body = 'pgTAP poruka Marku' $$,
  '42501', null, 'a sent message cannot be edited');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
update public.messages set deleted_at = now() where body = 'pgTAP poruka Marku';
select is(
  (select count(*)::int from public.messages where body = 'pgTAP poruka Marku' and deleted_at is null),
  1, 'the recipient cannot delete a message');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select lives_ok(
  $$ update public.messages set deleted_at = '2000-01-01' where body = 'pgTAP poruka Jeleni' $$,
  'the sender deletes their message');
select ok(
  (select body is null and deleted_at > '2026-01-01' from public.messages
   where recipient_id = '00000000-0000-4000-8000-000000000004' and sender_id = '00000000-0000-4000-8000-000000000001'),
  'a deleted message keeps no text and the server''s time');
update public.messages set deleted_at = null
  where recipient_id = '00000000-0000-4000-8000-000000000004' and sender_id = '00000000-0000-4000-8000-000000000001';
select ok(
  (select deleted_at is not null from public.messages
   where recipient_id = '00000000-0000-4000-8000-000000000004' and sender_id = '00000000-0000-4000-8000-000000000001'),
  'a deleted message stays deleted');

-- ---------------------------------------------------------------------------
-- unread counts, read marks, my_conversations()
-- ---------------------------------------------------------------------------
select is(public.unread_message_count(), 2, 'Boban has two unread messages (the deleted one does not count)');
select is(
  (select unread_count from public.my_conversations() where username = 'marko_sf'), 1,
  'my_conversations() counts the unread messages per conversation');
select ok(
  (select last_mine and not last_deleted and last_body = 'pgTAP poruka Marku'
   from public.my_conversations() where username = 'marko_sf'),
  'my_conversations() shows the last message');
select ok(
  (select last_mine and last_deleted and last_body is null
   from public.my_conversations() where username = 'jelena'),
  'my_conversations() shows a deleted last message without text');

select lives_ok($$ select public.mark_conversation_read('00000000-0000-4000-8000-000000000003') $$,
  'Boban reads the conversation with Marko');
select is(public.unread_message_count(), 1, 'reading a conversation clears its unread messages');
select ok(
  (select read_at = now() from public.conversation_reads
   where user_id = '00000000-0000-4000-8000-000000000001' and other_id = '00000000-0000-4000-8000-000000000003'),
  'the read mark has the server''s time');
update public.conversation_reads set read_at = '2100-01-01'
  where user_id = '00000000-0000-4000-8000-000000000001' and other_id = '00000000-0000-4000-8000-000000000005';
select ok(
  (select read_at = now() from public.conversation_reads
   where user_id = '00000000-0000-4000-8000-000000000001' and other_id = '00000000-0000-4000-8000-000000000005'),
  'nobody moves a read mark into the future');
select throws_ok(
  $$ insert into public.conversation_reads (user_id, other_id) values
     ('00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000006') $$,
  '42501', null, 'nobody marks a conversation read in someone else''s name');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
select ok(
  (select read_at is not null from public.conversation_reads
   where user_id = '00000000-0000-4000-8000-000000000001' and other_id = '00000000-0000-4000-8000-000000000003'),
  'the other reader sees how far the conversation was read ("Seen")');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000006","role":"authenticated"}', true);
select is((select count(*)::int from public.messages), 0, 'a stranger sees nobody''s messages');
select is((select count(*)::int from public.conversation_reads), 0, 'a stranger sees nobody''s read marks');

-- ---------------------------------------------------------------------------
-- blocks
-- ---------------------------------------------------------------------------
-- Milica asks Boban for Zadužbina, then blocks him: her pending request is cancelled
select lives_ok(
  $$ insert into public.trade_requests (requester_id, owner_id, book_id, gift) values
     ('00000000-0000-4000-8000-000000000006', '00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', true) $$,
  'Milica asks Boban for a trade');
select lives_ok(
  $$ insert into public.blocks (blocker_id, blocked_id) values
     ('00000000-0000-4000-8000-000000000006', '00000000-0000-4000-8000-000000000001') $$,
  'Milica blocks Boban');
select is(
  (select status from public.trade_requests where requester_id = '00000000-0000-4000-8000-000000000006'),
  'cancelled', 'blocking cancels the blocker''s pending trade requests');
select throws_ok(
  $$ insert into public.blocks (blocker_id, blocked_id) values
     ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000004') $$,
  '42501', null, 'nobody blocks in someone else''s name');

-- Boban blocks Nikola (pending friend request from Nikola, accepted trade) and Jelena
-- (her pending trade request to Boban)
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select is((select count(*)::int from public.blocks), 0, 'the blocked reader does not see the block');
insert into public.blocks (blocker_id, blocked_id) values
  ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000005'),
  ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000004');
select is(
  (select count(*)::int from public.friendships where requester_id = '00000000-0000-4000-8000-000000000005'),
  0, 'blocking deletes the friend request between the two');
select is(
  (select status from public.trade_requests where requester_id = '00000000-0000-4000-8000-000000000004'),
  'declined', 'blocking declines the blocked reader''s pending trade requests');
select is(
  (select status from public.trade_requests where owner_id = '00000000-0000-4000-8000-000000000005'),
  'accepted', 'an accepted trade stays in the history');
select is(
  (select count(*)::int from public.trade_contacts where user_id = '00000000-0000-4000-8000-000000000005'),
  0, 'a blocked trade partner''s contact is hidden');
select ok(not public.can_message('00000000-0000-4000-8000-000000000004'), 'the blocker cannot write either');
select ok(
  (select blocked from public.my_conversations() where username = 'jelena'),
  'my_conversations() marks the readers the reader blocked');
select is(
  (select count(*)::int from public.messages where '00000000-0000-4000-8000-000000000004' in (sender_id, recipient_id)),
  3, 'the history of a blocked conversation stays readable');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
select throws_ok(
  $$ insert into public.messages (sender_id, recipient_id, body) values
     ('00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000001', 'Zdravo?') $$,
  '42501', null, 'a blocked reader cannot write');
select throws_ok(
  $$ insert into public.friendships (requester_id, addressee_id) values
     ('00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000001') $$,
  '42501', null, 'a blocked reader cannot send a friend request');
select throws_ok(
  $$ insert into public.trade_requests (requester_id, owner_id, book_id, gift) values
     ('00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', true) $$,
  '42501', null, 'a blocked reader cannot ask for a trade');
delete from public.blocks where blocker_id = '00000000-0000-4000-8000-000000000001';

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select is((select count(*)::int from public.blocks), 2, 'the blocked reader cannot remove a block');
delete from public.blocks where blocked_id = '00000000-0000-4000-8000-000000000004';
select ok(public.can_message('00000000-0000-4000-8000-000000000004'), 'after unblocking the two may write again');

-- ---------------------------------------------------------------------------
-- Realtime: one private topic per reader
-- ---------------------------------------------------------------------------
select set_config('realtime.topic', 'user:00000000-0000-4000-8000-000000000001', true);
select ok((select count(*) > 0 from realtime.messages), 'a reader receives broadcasts on their own topic');
select set_config('realtime.topic', 'user:00000000-0000-4000-8000-000000000003', true);
select is((select count(*)::int from realtime.messages), 0, 'a reader cannot receive another reader''s topic');
select throws_ok(
  $$ insert into realtime.messages (topic, extension, payload, event, private) values
     ('user:00000000-0000-4000-8000-000000000003', 'broadcast', '{}', 'message', true) $$,
  '42501', null, 'readers cannot broadcast themselves');

reset role;
select ok(
  (select count(*) = 1 from realtime.messages
   where topic = 'user:00000000-0000-4000-8000-000000000003' and event = 'message'
     and payload ->> 'body' = 'pgTAP poruka Marku'),
  'a new message is broadcast to the recipient''s topic');
select ok(
  (select count(*) = 1 from realtime.messages
   where topic = 'user:00000000-0000-4000-8000-000000000003' and event = 'read'
     and payload ->> 'user_id' = '00000000-0000-4000-8000-000000000001'
     and (payload ->> 'read_at')::timestamptz = now()),
  'reading a conversation is broadcast to the other reader');

select * from finish();
rollback;
