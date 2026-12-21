-- Phase 10a: friendships, trade requests, trade contacts, my_connections(), trade_cards,
-- recommended_books(). Readers from the seed: Boban ...0001, Ana ...0002, Marko ...0003,
-- Jelena ...0004, Nikola ...0005, Milica ...0006.
-- Seeded: Boban-Marko and Ana-Boban friends, Nikola -> Boban pending; trade request
-- Jelena -> Boban (Zadužbina for Zločin i kazna, pending), Boban -> Nikola (Hazarski rečnik for
-- Marsovac, accepted). Contacts: Boban, Jelena, Nikola.
begin;
select plan(39);

-- ---------------------------------------------------------------------------
-- privileges
-- ---------------------------------------------------------------------------
select ok(
  not has_table_privilege('anon', 'public.friendships', 'select')
  and not has_table_privilege('anon', 'public.trade_requests', 'select')
  and not has_table_privilege('anon', 'public.trade_contacts', 'select')
  and not has_table_privilege('anon', 'public.trade_cards', 'select'),
  'guests have no access to friendships, trades or contacts');
select ok(
  not has_table_privilege('service_role', 'public.friendships', 'select')
  and not has_table_privilege('service_role', 'public.trade_requests', 'select')
  and not has_table_privilege('service_role', 'public.trade_contacts', 'select'),
  'service_role gets no privileges it does not need');
select ok(
  not has_function_privilege('anon', 'public.my_connections()', 'execute')
  and not has_function_privilege('anon', 'public.recommended_books()', 'execute'),
  'guests cannot call my_connections() or recommended_books()');
select ok(
  not has_column_privilege('authenticated', 'public.friendships', 'status', 'insert')
  and not has_column_privilege('authenticated', 'public.trade_requests', 'status', 'insert'),
  'clients cannot choose the status of a new request');

-- ---------------------------------------------------------------------------
-- friendships: signed in as Jelena (no friendships of her own yet)
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000004","role":"authenticated"}', true);

select is((select count(*)::int from public.friendships), 0, 'a stranger sees no one else''s friendships');
select throws_ok(
  $$ insert into public.friendships (requester_id, addressee_id) values
     ('00000000-0000-4000-8000-000000000006', '00000000-0000-4000-8000-000000000002') $$,
  '42501', null, 'nobody sends a request in someone else''s name');
select throws_ok(
  $$ insert into public.friendships (requester_id, addressee_id) values
     ('00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000004') $$,
  '23514', null, 'nobody befriends themselves');
select lives_ok(
  $$ insert into public.friendships (requester_id, addressee_id) values
     ('00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000006') $$,
  'Jelena sends Milica a request');
select is(
  (select status from public.friendships where addressee_id = '00000000-0000-4000-8000-000000000006'),
  'pending', 'a new request is pending');
select is(
  (select relation from public.my_connections() where username = 'milica'), 'sent',
  'my_connections() shows the request as sent');

-- the requester cannot accept her own request (0 rows: USING hides it)
update public.friendships set status = 'accepted' where addressee_id = '00000000-0000-4000-8000-000000000006';
select is(
  (select status from public.friendships where addressee_id = '00000000-0000-4000-8000-000000000006'),
  'pending', 'the requester cannot accept her own request');

-- Milica asks back: the pair already has a row
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000006","role":"authenticated"}', true);
select throws_ok(
  $$ insert into public.friendships (requester_id, addressee_id) values
     ('00000000-0000-4000-8000-000000000006', '00000000-0000-4000-8000-000000000004') $$,
  '23505', null, 'a pair has only one row, whoever asked first');
select is(
  (select relation from public.my_connections() where username = 'jelena'), 'incoming',
  'the addressee sees the request as incoming');
select lives_ok(
  $$ update public.friendships set status = 'accepted' where requester_id = '00000000-0000-4000-8000-000000000004' $$,
  'the addressee accepts');
select ok(
  (select status = 'accepted' and accepted_at is not null from public.friendships
   where requester_id = '00000000-0000-4000-8000-000000000004'),
  'an accepted friendship gets accepted_at');
select is(
  (select relation from public.my_connections() where username = 'jelena'), 'friend',
  'my_connections() now lists a friend');

-- Boban (not part of it) cannot end it; Jelena can
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
delete from public.friendships where requester_id = '00000000-0000-4000-8000-000000000004';
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
select is((select count(*)::int from public.friendships), 1, 'an outsider cannot end a friendship');
delete from public.friendships where addressee_id = '00000000-0000-4000-8000-000000000006';
select is((select count(*)::int from public.friendships), 0, 'either reader ends a friendship');

-- Boban's view of the seed
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select set_eq(
  $$ select username || ':' || relation from public.my_connections() $$,
  array['marko_sf:friend', 'ana.cita:friend', 'nikola.r:incoming'],
  'my_connections() lists friends and incoming requests');
select is(
  (select shared_count from public.my_connections() where username = 'marko_sf'),
  (select count(*)::int from public.user_books m
   join public.user_books b on b.book_id = m.book_id and b.user_id = '00000000-0000-4000-8000-000000000001'
   where m.user_id = '00000000-0000-4000-8000-000000000003'),
  'shared_count counts the books on both shelves');

-- ---------------------------------------------------------------------------
-- trade requests: Milica asks Ana for Leva ruka tame (offered for trade)
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000006","role":"authenticated"}', true);

select throws_ok(
  $$ insert into public.trade_requests (requester_id, owner_id, book_id, gift) values
     ('00000000-0000-4000-8000-000000000006', '00000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000011', true) $$,
  '42501', null, 'a book that is not offered for trade cannot be asked for');
select throws_ok(
  $$ insert into public.trade_requests (requester_id, owner_id, book_id, offered_book_id) values
     ('00000000-0000-4000-8000-000000000006', '00000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000016', '10000000-0000-4000-8000-000000000014') $$,
  '42501', null, 'an offered book needs its condition first');
select throws_ok(
  $$ insert into public.trade_requests (requester_id, owner_id, book_id, gift) values
     ('00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000016', true) $$,
  '42501', null, 'nobody asks in someone else''s name');
select throws_ok(
  $$ insert into public.trade_requests (requester_id, owner_id, book_id, gift, note) values
     ('00000000-0000-4000-8000-000000000006', '00000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000016', true, '   ') $$,
  '23514', null, 'a note is never blank');
select lives_ok(
  $$ insert into public.trade_requests (requester_id, owner_id, book_id, offered_book_id, note) values
     ('00000000-0000-4000-8000-000000000006', '00000000-0000-4000-8000-000000000002',
      '10000000-0000-4000-8000-000000000016', '10000000-0000-4000-8000-000000000011', 'Menjam za Hobita?') $$,
  'Milica asks Ana for an offered book, offering one of her own');
select throws_ok(
  $$ insert into public.trade_requests (requester_id, owner_id, book_id, gift) values
     ('00000000-0000-4000-8000-000000000006', '00000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000016', true) $$,
  '23505', null, 'one open request per reader, owner and book');

-- the requester cannot accept; she may cancel only
select throws_ok(
  $$ update public.trade_requests set status = 'accepted' where requester_id = '00000000-0000-4000-8000-000000000006' $$,
  '42501', null, 'the requester cannot accept her own request');
select is(
  (select direction || ':' || other_username from public.trade_cards where book_id = '10000000-0000-4000-8000-000000000016'),
  'sent:ana.cita', 'trade_cards shows a sent request with the owner');

-- an outsider sees nothing and changes nothing
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
select is(
  (select count(*)::int from public.trade_requests
   where '00000000-0000-4000-8000-000000000003' not in (requester_id, owner_id)),
  0, 'an outsider sees no one else''s trade requests');
update public.trade_requests set status = 'declined' where requester_id = '00000000-0000-4000-8000-000000000006';

-- Ana: no contact of Milica's yet; she accepts
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
select is(
  (select status from public.trade_requests where requester_id = '00000000-0000-4000-8000-000000000006'),
  'pending', 'an outsider cannot answer a request');
select throws_ok(
  $$ update public.trade_requests set status = 'cancelled' where requester_id = '00000000-0000-4000-8000-000000000006' $$,
  '42501', null, 'the owner cannot cancel in the requester''s name');
select lives_ok(
  $$ insert into public.trade_contacts (user_id, contact) values ('00000000-0000-4000-8000-000000000002', 'Ana, 064 000 000') $$,
  'Ana adds her own contact');
select throws_ok(
  $$ insert into public.trade_contacts (user_id, contact) values ('00000000-0000-4000-8000-000000000006', 'fake') $$,
  '42501', null, 'nobody writes someone else''s contact');
select lives_ok(
  $$ update public.trade_requests set status = 'accepted' where requester_id = '00000000-0000-4000-8000-000000000006' $$,
  'the owner accepts');
select ok(
  (select responded_at is not null from public.trade_requests where requester_id = '00000000-0000-4000-8000-000000000006'),
  'an answered request gets responded_at');

-- contacts: Milica now sees Ana's; Jelena's request to Boban is still pending
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000006","role":"authenticated"}', true);
select is(
  (select other_contact from public.trade_cards where book_id = '10000000-0000-4000-8000-000000000016'),
  'Ana, 064 000 000', 'after acceptance the requester sees the owner''s contact');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select set_eq(
  $$ select user_id::text from public.trade_contacts $$,
  array['00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000005'],
  'contacts are visible to the reader and accepted partners only (not Jelena''s, pending)');

-- ---------------------------------------------------------------------------
-- recommended_books(): Boban
-- ---------------------------------------------------------------------------
select is(
  (select count(*)::int from public.recommended_books() r
   where exists (select 1 from public.user_books ub
                 where ub.user_id = '00000000-0000-4000-8000-000000000001' and ub.book_id = r.id)),
  0, 'recommendations leave out the reader''s own shelf (wishlist included)');
select ok(
  (select count(*) > 0 and bool_and(score > 0 and recommender_count > 0) from public.recommended_books()),
  'recommendations have a positive score and at least one recommender');

reset role;
select * from finish();
rollback;
