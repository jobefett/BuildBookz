-- Improvements group 5 (trades 2): owners offer books to readers who want them, and both
-- readers confirm a finished trade with complete_trade(), each moving only their own shelf.
-- Readers from the seed: Boban ...0001, Ana ...0002, Marko ...0003, Jelena ...0004,
-- Nikola ...0005, Milica ...0006. Books: Dina ...001, 1984 ...003, Marsovac ...004,
-- Hazarski rečnik ...009, Hobit ...011, Solaris ...013, Mali princ ...014,
-- Leva ruka tame ...016.
-- Seeded: Ana owns Dina (for trade), Hobit, Mali princ, Leva ruka tame (for trade); Boban
-- wishes for Solaris, Leva ruka tame and Hazarski rečnik; Jelena wishes for Mali princ; Nikola
-- wishes for Dina; Ana blocked Nikola. Trades: Jelena -> Boban pending (...0001), Boban and
-- Nikola accepted Hazarski rečnik for Marsovac (...0002), Jelena offers 1984 to Marko (...0003).
begin;
select plan(38);

-- clients cannot choose a request's id, so the tests find their requests through this helper
-- (it only exists inside this rolled-back transaction)
create function public.t_offer(requester uuid, book uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select r.id from public.trade_requests r where r.requester_id = requester and r.book_id = book;
$$;
grant execute on function public.t_offer(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- privileges
-- ---------------------------------------------------------------------------
select ok(
  not has_function_privilege('anon', 'public.complete_trade(uuid)', 'execute')
  and not has_function_privilege('service_role', 'public.complete_trade(uuid)', 'execute'),
  'only signed-in readers can call complete_trade()');
select ok(
  not has_column_privilege('authenticated', 'public.trade_requests', 'owner_done_at', 'update')
  and not has_column_privilege('authenticated', 'public.trade_requests', 'requester_done_at', 'update')
  and not has_column_privilege('authenticated', 'public.trade_requests', 'owner_done_at', 'insert')
  and not has_column_privilege('authenticated', 'public.trade_requests', 'requester_done_at', 'insert'),
  'clients cannot write the confirmations');
select ok(
  has_column_privilege('authenticated', 'public.trade_requests', 'initiator', 'insert')
  and not has_column_privilege('authenticated', 'public.trade_requests', 'initiator', 'update'),
  'the initiator is chosen on insert and never changed');
select is(
  (select initiator from public.trade_requests where id = '20000000-0000-4000-8000-000000000001'),
  'requester', 'requests from before trades 2 were started by the requester');

-- ---------------------------------------------------------------------------
-- trade_board: each book once, with every reader who offers or wants it
-- ---------------------------------------------------------------------------
select ok(
  has_table_privilege('anon', 'public.trade_board', 'select')
  and not has_table_privilege('anon', 'public.trade_board', 'insert')
  and not has_table_privilege('service_role', 'public.trade_board', 'select'),
  'guests read trade_board; nobody writes it');

-- Marko wishes for Mali princ too, and Boban offers Dina (Ana offers it already)
insert into public.user_books (user_id, book_id, status) values
  ('00000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000014', 'wishlist');
update public.user_books set available_for_trade = true, condition = 'used'
where user_id = '00000000-0000-4000-8000-000000000001' and book_id = '10000000-0000-4000-8000-000000000001';

set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select ok(
  (select array_agg(r ->> 'username') @> array['jelena', 'marko_sf']
          and count(*) = max(tb.reader_count)
   from public.trade_board tb, jsonb_array_elements(tb.readers) r
   where tb.kind = 'wanted' and tb.book_id = '10000000-0000-4000-8000-000000000014'),
  'a book wished for by two readers lists both');
select ok(
  (select count(*) = 1 and max(reader_count) >= 2 from public.trade_board
   where kind = 'offers' and book_id = '10000000-0000-4000-8000-000000000001'),
  'a book offered by two readers is one row with both');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
select ok(
  (select not readers @> '[{"username": "jelena"}]' and readers @> '[{"username": "marko_sf"}]'
   from public.trade_board
   where kind = 'wanted' and book_id = '10000000-0000-4000-8000-000000000014'),
  'the signed-in reader''s own wish is left out');
reset role;

-- ---------------------------------------------------------------------------
-- owner offers: signed in as Ana, who said what her copies are like (13_trade_conditions tests
-- that an offer needs it)
-- ---------------------------------------------------------------------------
update public.user_books set condition = 'used'
where user_id = '00000000-0000-4000-8000-000000000002' and status = 'owned' and condition is null;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}', true);

select throws_ok(
  $$ insert into public.trade_requests (requester_id, owner_id, book_id, initiator) values
     ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000011', 'owner') $$,
  '42501', null, 'an owner offers a book only to a reader who wants it');
select throws_ok(
  $$ insert into public.trade_requests (requester_id, owner_id, book_id, initiator) values
     ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000013', 'owner') $$,
  '42501', null, 'an owner offers only a book they own');
select throws_ok(
  $$ insert into public.trade_requests (requester_id, owner_id, book_id, initiator) values
     ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000013', 'owner') $$,
  '42501', null, 'nobody offers in someone else''s name');
select throws_ok(
  $$ insert into public.trade_requests (requester_id, owner_id, book_id, initiator) values
     ('00000000-0000-4000-8000-000000000005', '00000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', 'owner') $$,
  '42501', null, 'no offers across a block');
select throws_ok(
  $$ insert into public.trade_requests (requester_id, owner_id, book_id, offered_book_id, initiator) values
     ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000016', '10000000-0000-4000-8000-000000000003', 'owner') $$,
  '42501', null, 'an owner asks in return only for one of the other reader''s trade books');
select lives_ok(
  $$ insert into public.trade_requests (requester_id, owner_id, book_id, note, initiator, gift) values
     ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002',
      '10000000-0000-4000-8000-000000000016', 'Tvoja je ako hoćeš.', 'owner', true) $$,
  'Ana gives Leva ruka tame to Boban, who wants it');
select lives_ok(
  $$ insert into public.trade_requests (requester_id, owner_id, book_id, initiator) values
     ('00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000002',
      '10000000-0000-4000-8000-000000000014', 'owner') $$,
  'Ana offers Mali princ to Jelena');
select is(
  (select direction || ':' || my_role || ':' || other_username from public.trade_cards
   where id = public.t_offer('00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000016')),
  'sent:owner:boban', 'the owner sees her offer as sent');
select throws_ok(
  $$ update public.trade_requests set status = 'accepted' where id = public.t_offer('00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000016') $$,
  '42501', null, 'the owner cannot accept her own offer');

-- ---------------------------------------------------------------------------
-- answering an offer: signed in as Boban
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}', true);

select is(
  (select direction || ':' || my_role || ':' || initiator from public.trade_cards
   where id = public.t_offer('00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000016')),
  'received:requester:owner', 'the wanting reader sees the offer as received');
select throws_ok(
  $$ insert into public.trade_requests (requester_id, owner_id, book_id, gift) values
     ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000016', true) $$,
  '23505', null, 'an open offer and an open request for the same book are one and the same');
select throws_ok(
  $$ update public.trade_requests set status = 'cancelled' where id = public.t_offer('00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000016') $$,
  '42501', null, 'the reader who got an offer declines it, never cancels it');
select throws_ok(
  $$ select public.complete_trade(public.t_offer('00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000016')) $$,
  '22023', null, 'a pending trade cannot be confirmed');
select lives_ok(
  $$ update public.trade_requests set status = 'accepted' where id = public.t_offer('00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000016') $$,
  'Boban accepts the offer');
select throws_ok(
  $$ update public.trade_requests set owner_done_at = now() where id = public.t_offer('00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000016') $$,
  '42501', null, 'a confirmation is never written directly');

-- ---------------------------------------------------------------------------
-- completing: Boban confirms first
-- ---------------------------------------------------------------------------
select is(
  public.complete_trade(public.t_offer('00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000016')), 'accepted',
  'one confirmation is not enough to complete the trade');
select is(
  (select status from public.user_books
   where user_id = '00000000-0000-4000-8000-000000000001' and book_id = '10000000-0000-4000-8000-000000000016'),
  'owned', 'the received book moves from the wishlist to the shelf');
select is(
  (select status from public.user_books
   where user_id = '00000000-0000-4000-8000-000000000002' and book_id = '10000000-0000-4000-8000-000000000016'),
  'owned', 'the other reader''s shelf stays as it was');
select throws_ok(
  $$ select public.complete_trade(public.t_offer('00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000016')) $$,
  '22023', null, 'a reader confirms only once');

-- an outsider can neither see nor confirm the trade
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
select throws_ok(
  $$ select public.complete_trade(public.t_offer('00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000016')) $$,
  'P0002', null, 'an outsider cannot confirm someone else''s trade');

-- Milica asks Ana for the same book while the trade is not finished
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000006","role":"authenticated"}', true);
select lives_ok(
  $$ insert into public.trade_requests (requester_id, owner_id, book_id, gift) values
     ('00000000-0000-4000-8000-000000000006', '00000000-0000-4000-8000-000000000002',
      '10000000-0000-4000-8000-000000000016', true) $$,
  'Milica asks Ana for the same book');

-- Ana confirms: the trade is completed and her copy leaves the shelf
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
select is(
  (select my_done::text || ':' || other_done::text from public.trade_cards
   where id = public.t_offer('00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000016')),
  'false:true', 'the owner sees that the other reader already confirmed');
select is(
  public.complete_trade(public.t_offer('00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000016')), 'completed',
  'the second confirmation completes the trade');
select is(
  (select count(*)::int from public.user_books
   where user_id = '00000000-0000-4000-8000-000000000002' and book_id = '10000000-0000-4000-8000-000000000016'),
  0, 'the given book leaves the giver''s shelf');
select is(
  (select status from public.trade_requests where id = public.t_offer('00000000-0000-4000-8000-000000000006', '10000000-0000-4000-8000-000000000016')),
  'declined', 'other open requests for the given book are declined');
select is(
  (select other_contact from public.trade_cards where id = public.t_offer('00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000016')),
  'Instagram @boban.knjige', 'the contact stays visible after the trade is completed');

-- ---------------------------------------------------------------------------
-- Nikola confirms the seeded trade with Boban (Hazarski rečnik for Marsovac)
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000005","role":"authenticated"}', true);
select is(
  public.complete_trade('20000000-0000-4000-8000-000000000002'), 'accepted',
  'the owner confirms the seeded trade');
select set_eq(
  $$ select book_id::text || ':' || status from public.user_books
     where user_id = '00000000-0000-4000-8000-000000000005'
       and book_id in ('10000000-0000-4000-8000-000000000009', '10000000-0000-4000-8000-000000000004') $$,
  array['10000000-0000-4000-8000-000000000004:owned'],
  'the owner gives his book away and gets the offered one');
select set_eq(
  $$ select book_id::text || ':' || status from public.user_books
     where user_id = '00000000-0000-4000-8000-000000000001'
       and book_id in ('10000000-0000-4000-8000-000000000009', '10000000-0000-4000-8000-000000000004') $$,
  array['10000000-0000-4000-8000-000000000009:wishlist', '10000000-0000-4000-8000-000000000004:owned'],
  'the requester''s shelf waits for his own confirmation');

-- ---------------------------------------------------------------------------
-- blocking: the reader who got an offer blocks the owner, so the offer is declined
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
insert into public.blocks (blocker_id, blocked_id) values
  ('00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000002');
select is(
  (select status from public.trade_requests where id = public.t_offer('00000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000014')),
  'declined', 'blocking the owner declines her pending offer');

reset role;
select * from finish();
rollback;
