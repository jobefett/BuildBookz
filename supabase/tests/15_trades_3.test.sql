-- Feedback group 2 (trades): a request offers a book or asks for a gift, an owner's offer is a
-- gift, asks for one of the other reader's trade books or lets them choose one of their own
-- (the owner then confirms), and an accepted trade can end as "did not happen" with a reason.
-- Readers from the seed: Boban ...0001, Ana ...0002, Marko ...0003, Jelena ...0004,
-- Milica ...0006. Books: Dina ...001, Zadužbina ...002, 1984 ...003, Marsovac ...004,
-- Derviš i smrt ...007, Majstor i Margarita ...008, Hobit ...011, Solaris ...013,
-- Mali princ ...014, Zločin i kazna ...015, Leva ruka tame ...016.
-- Seeded: Boban owns Zadužbina (for trade), Dina, 1984 and Marsovac (for trade); he wishes for
-- Solaris and Leva ruka tame. Marko owns Solaris (for trade), Dina, Marsovac and wishes for
-- 1984. Milica owns Hobit (for trade) and Mali princ, wishes for Marsovac. Ana owns Leva ruka
-- tame (for trade) and Mali princ, which Jelena wishes for. Jelena asks Boban for Zadužbina
-- (...0001); Jelena gives 1984 to Marko (...0003, a gift).
begin;
select plan(44);

-- clients cannot choose a request's id, so the tests find their requests through this helper
-- (it only exists inside this rolled-back transaction)
create function public.t_trade(requester uuid, owner uuid, book uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select r.id from public.trade_requests r
  where r.requester_id = requester and r.owner_id = owner and r.book_id = book
  order by r.created_at desc limit 1;
$$;
grant execute on function public.t_trade(uuid, uuid, uuid) to authenticated;

-- the copies the tests give away have a known condition
update public.user_books set condition = 'used'
where (user_id, book_id) in (
  ('00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000003'),
  ('00000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000004'),
  ('00000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000014'));

-- ---------------------------------------------------------------------------
-- privileges
-- ---------------------------------------------------------------------------
select ok(
  has_column_privilege('authenticated', 'public.trade_requests', 'gift', 'insert')
  and not has_column_privilege('authenticated', 'public.trade_requests', 'gift', 'update'),
  'a gift is chosen on insert and never changed');
select ok(
  has_column_privilege('authenticated', 'public.trade_requests', 'offered_book_id', 'update')
  and has_column_privilege('authenticated', 'public.trade_requests', 'failed_reason', 'update')
  and has_column_privilege('authenticated', 'public.trade_requests', 'failed_note', 'update'),
  'clients answer with a book and say why a trade did not happen');
select ok(
  not has_column_privilege('authenticated', 'public.trade_requests', 'answered_at', 'update')
  and not has_column_privilege('authenticated', 'public.trade_requests', 'answered_at', 'insert')
  and not has_column_privilege('authenticated', 'public.trade_requests', 'failed_by', 'update')
  and not has_column_privilege('authenticated', 'public.trade_requests', 'failed_by', 'insert'),
  'the time of an answer and who ended a trade are never written by clients');
select ok(
  not has_function_privilege('authenticated', 'public.trade_requests_guard()', 'execute'),
  'the guard is not callable');

-- ---------------------------------------------------------------------------
-- requests: a book or a gift, never nothing (signed in as Milica)
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000006","role":"authenticated"}', true);

select throws_ok(
  $$ insert into public.trade_requests (requester_id, owner_id, book_id) values
     ('00000000-0000-4000-8000-000000000006', '00000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000016') $$,
  '42501', null, 'a request offers a book or asks for a gift');
select throws_ok(
  $$ insert into public.trade_requests (requester_id, owner_id, book_id, offered_book_id, gift) values
     ('00000000-0000-4000-8000-000000000006', '00000000-0000-4000-8000-000000000002',
      '10000000-0000-4000-8000-000000000016', '10000000-0000-4000-8000-000000000011', true) $$,
  '23514', null, 'a gift has no book in return');
select throws_ok(
  $$ insert into public.trade_requests (requester_id, owner_id, book_id, offered_book_id) values
     ('00000000-0000-4000-8000-000000000006', '00000000-0000-4000-8000-000000000002',
      '10000000-0000-4000-8000-000000000016', '10000000-0000-4000-8000-000000000014') $$,
  '42501', null, 'a copy whose condition is not known cannot be offered');
update public.user_books set condition = 'like_new'
where user_id = '00000000-0000-4000-8000-000000000006' and book_id = '10000000-0000-4000-8000-000000000014';
select lives_ok(
  $$ insert into public.trade_requests (requester_id, owner_id, book_id, offered_book_id) values
     ('00000000-0000-4000-8000-000000000006', '00000000-0000-4000-8000-000000000002',
      '10000000-0000-4000-8000-000000000016', '10000000-0000-4000-8000-000000000014') $$,
  'any book the requester owns can be offered once its condition is known');
select is(
  (select available_for_trade from public.user_books
   where user_id = '00000000-0000-4000-8000-000000000006' and book_id = '10000000-0000-4000-8000-000000000014'),
  false, 'offering a book in a request does not put it up for trade');
select lives_ok(
  $$ insert into public.trade_requests (requester_id, owner_id, book_id, gift, note) values
     ('00000000-0000-4000-8000-000000000006', '00000000-0000-4000-8000-000000000003',
      '10000000-0000-4000-8000-000000000013', true, 'Molim kao poklon.') $$,
  'a request may ask for the book as a gift');

-- ---------------------------------------------------------------------------
-- an owner asks for one of the other reader's trade books (signed in as Boban)
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}', true);

select throws_ok(
  $$ insert into public.trade_requests (requester_id, owner_id, book_id, offered_book_id, initiator) values
     ('00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000001',
      '10000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000001', 'owner') $$,
  '42501', null, 'an owner asks only for a book the other reader offers for trade');
select throws_ok(
  $$ insert into public.trade_requests (requester_id, owner_id, book_id, offered_book_id, initiator, gift) values
     ('00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000001',
      '10000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000013', 'owner', true) $$,
  '23514', null, 'a gift asks for nothing back');
select lives_ok(
  $$ insert into public.trade_requests (requester_id, owner_id, book_id, offered_book_id, initiator) values
     ('00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000001',
      '10000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000013', 'owner') $$,
  'Boban offers 1984 to Marko and asks for his Solaris');

-- ---------------------------------------------------------------------------
-- an offer that lets the other reader choose (signed in as Marko)
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000003","role":"authenticated"}', true);

select is(
  (select gift::text || ':' || answered::text from public.trade_cards
   where id = '20000000-0000-4000-8000-000000000003'),
  'true:false', 'an offer from before that asked for nothing is a gift');
select lives_ok(
  $$ update public.trade_requests set status = 'accepted'
     where id = public.t_trade('00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000003') $$,
  'Marko accepts an offer that names his book');
select lives_ok(
  $$ insert into public.trade_requests (requester_id, owner_id, book_id, initiator) values
     ('00000000-0000-4000-8000-000000000006', '00000000-0000-4000-8000-000000000003',
      '10000000-0000-4000-8000-000000000004', 'owner') $$,
  'Marko offers Marsovac to Milica and lets her choose what she gives');
select throws_ok(
  $$ update public.trade_requests set offered_book_id = '10000000-0000-4000-8000-000000000011'
     where id = public.t_trade('00000000-0000-4000-8000-000000000006', '00000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000004') $$,
  '42501', null, 'the owner does not choose for the other reader');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000006","role":"authenticated"}', true);
select throws_ok(
  $$ update public.trade_requests set status = 'accepted'
     where id = public.t_trade('00000000-0000-4000-8000-000000000006', '00000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000004') $$,
  '42501', null, 'an offer that lets the reader choose is not accepted without a book');
select throws_ok(
  $$ update public.trade_requests set offered_book_id = '10000000-0000-4000-8000-000000000008'
     where id = public.t_trade('00000000-0000-4000-8000-000000000006', '00000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000004') $$,
  '42501', null, 'the answer names a book the reader owns, its condition known');
select throws_ok(
  $$ update public.trade_requests set offered_book_id = '10000000-0000-4000-8000-000000000011', status = 'accepted'
     where id = public.t_trade('00000000-0000-4000-8000-000000000006', '00000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000004') $$,
  '42501', null, 'answering and accepting are two steps');
select lives_ok(
  $$ update public.trade_requests set offered_book_id = '10000000-0000-4000-8000-000000000011'
     where id = public.t_trade('00000000-0000-4000-8000-000000000006', '00000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000004') $$,
  'Milica answers with her Hobit');
select is(
  (select direction || ':' || answered::text || ':' || offered_title from public.trade_cards
   where id = public.t_trade('00000000-0000-4000-8000-000000000006', '00000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000004')),
  'received:true:Hobit', 'the answer is on the ticket');
select throws_ok(
  $$ update public.trade_requests set offered_book_id = '10000000-0000-4000-8000-000000000014'
     where id = public.t_trade('00000000-0000-4000-8000-000000000006', '00000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000004') $$,
  '42501', null, 'the book in an answer is chosen once');
select throws_ok(
  $$ update public.trade_requests set status = 'accepted'
     where id = public.t_trade('00000000-0000-4000-8000-000000000006', '00000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000004') $$,
  '42501', null, 'the reader who answered does not accept for the owner');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
select is(
  (select direction || ':' || answered::text from public.trade_cards
   where id = public.t_trade('00000000-0000-4000-8000-000000000006', '00000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000004')),
  'sent:true', 'the owner sees the answer among the offers they sent');
select throws_ok(
  $$ update public.trade_requests set status = 'cancelled'
     where id = public.t_trade('00000000-0000-4000-8000-000000000006', '00000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000004') $$,
  '42501', null, 'an answered offer is declined, not withdrawn');
select lives_ok(
  $$ update public.trade_requests set status = 'declined'
     where id = public.t_trade('00000000-0000-4000-8000-000000000006', '00000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000004') $$,
  'the owner declines the book chosen for his offer');

-- Ana lets Jelena choose; Jelena answers and then gives up
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
insert into public.trade_requests (requester_id, owner_id, book_id, initiator) values
  ('00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000014', 'owner');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
update public.trade_requests set offered_book_id = '10000000-0000-4000-8000-000000000015'
where id = public.t_trade('00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000014');
select lives_ok(
  $$ update public.trade_requests set status = 'declined'
     where id = public.t_trade('00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000014') $$,
  'the reader who answered may still give up');

-- ---------------------------------------------------------------------------
-- a trade that did not happen: Boban and Marko's 1984 for Solaris (accepted above)
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select throws_ok(
  $$ update public.trade_requests set status = 'declined'
     where id = public.t_trade('00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000003') $$,
  '42501', null, 'an accepted trade is not declined afterwards');
select is(
  public.complete_trade(public.t_trade('00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000003')),
  'accepted', 'Boban confirms the trade first');
update public.trade_requests set status = 'failed', failed_reason = 'no_show'
where id = public.t_trade('00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000003');
select is(
  (select status from public.trade_cards
   where id = public.t_trade('00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000003')),
  'accepted', 'a reader who confirmed the trade cannot say it did not happen');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
select throws_ok(
  $$ update public.trade_requests set status = 'failed'
     where id = public.t_trade('00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000003') $$,
  '23514', null, 'a trade that did not happen has a reason');
select throws_ok(
  $$ update public.trade_requests set status = 'failed', failed_reason = 'other'
     where id = public.t_trade('00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000003') $$,
  '23514', null, '"other" needs the reader''s own words');
select throws_ok(
  $$ update public.trade_requests set status = 'failed', failed_reason = 'no_show', failed_note = 'Nije došao.'
     where id = public.t_trade('00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000003') $$,
  '23514', null, 'only "other" has the reader''s own words');
select throws_ok(
  $$ update public.trade_requests set failed_reason = 'no_show'
     where id = public.t_trade('00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000003') $$,
  '42501', null, 'a reason alone does not end a trade');
select lives_ok(
  $$ update public.trade_requests set status = 'failed', failed_reason = 'other', failed_note = 'Knjiga je ostala kod brata.'
     where id = public.t_trade('00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000003') $$,
  'Marko says the trade did not happen, after Boban confirmed it');
select is(
  (select failed_by_me::text || ':' || failed_reason || ':' || coalesce(other_contact, '-') from public.trade_cards
   where id = public.t_trade('00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000003')),
  'true:other:-', 'the reader who ended it sees their own reason, and no contact any more');
select is(
  (select status from public.user_books
   where user_id = '00000000-0000-4000-8000-000000000003' and book_id = '10000000-0000-4000-8000-000000000013'),
  'owned', 'nothing leaves the shelf of the reader who ended the trade');
select throws_ok(
  $$ select public.complete_trade(public.t_trade('00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000003')) $$,
  '22023', null, 'a trade that did not happen cannot be confirmed');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select is(
  (select failed_by_me::text || ':' || failed_note from public.trade_cards
   where id = public.t_trade('00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000003')),
  'false:Knjiga je ostala kod brata.', 'the other side sees the reason');
select is(
  (select count(*)::int from public.user_books
   where user_id = '00000000-0000-4000-8000-000000000001'
     and book_id in ('10000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000013') and status = 'owned'),
  1, 'the shelf Boban changed with his confirmation is not moved back');
update public.trade_requests set status = 'accepted'
where id = public.t_trade('00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000003');
select is(
  (select status from public.trade_requests
   where id = public.t_trade('00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000003')),
  'failed', 'a trade that did not happen stays so');

-- ---------------------------------------------------------------------------
-- a given copy closes the owners' offers that ask for it
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
select lives_ok(
  $$ insert into public.trade_requests (requester_id, owner_id, book_id, offered_book_id, initiator) values
     ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002',
      '10000000-0000-4000-8000-000000000016', '10000000-0000-4000-8000-000000000002', 'owner') $$,
  'Ana offers Leva ruka tame to Boban for his Zadužbina');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
update public.trade_requests set status = 'accepted' where id = '20000000-0000-4000-8000-000000000001';
select public.complete_trade('20000000-0000-4000-8000-000000000001');
select is(
  (select status from public.trade_requests
   where id = public.t_trade('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000016')),
  'declined', 'Zadužbina went to Jelena, so Ana''s offer that asked for it is declined');

reset role;
select * from finish();
rollback;
