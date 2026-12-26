-- Redesign, step 4: the condition of a copy, the trade board and its counts, the cards of a
-- trade, and the shelves of similar readers. Readers from the seed: Boban ...0001, Ana ...0002,
-- Marko ...0003, Jelena ...0004, Nikola ...0005, Milica ...0006. Boban offers Zaduzbina ...002
-- (used) and Marsovac ...004 (an old offer without a condition).
begin;
select plan(37);

create function pg_temp.sign_in(reader text) returns void language sql as $$
  select set_config('request.jwt.claims',
    format('{"sub":"00000000-0000-4000-8000-00000000000%s","role":"authenticated"}', reader), true);
$$;

-- ---------------------------------------------------------------------------
-- who may read what
-- ---------------------------------------------------------------------------
select ok(
  has_table_privilege('anon', 'public.trade_board', 'select')
  and has_table_privilege('anon', 'public.trade_board_counts', 'select')
  and has_table_privilege('authenticated', 'public.trade_board_counts', 'select'),
  'everybody reads the board and its counts');
select ok(
  not has_table_privilege('service_role', 'public.trade_board', 'select')
  and not has_table_privilege('service_role', 'public.trade_board_counts', 'select')
  and not has_table_privilege('authenticated', 'public.trade_board_counts', 'insert'),
  'the board gives nobody more than reading');
select ok(
  not has_function_privilege('anon', 'public.similar_shelves(uuid[], int)', 'execute')
  and has_function_privilege('authenticated', 'public.similar_shelves(uuid[], int)', 'execute')
  and not has_function_privilege('service_role', 'public.similar_shelves(uuid[], int)', 'execute'),
  'shared books need a signed-in reader');
select ok(
  not has_function_privilege('anon', 'public.wished_offers()', 'execute')
  and has_function_privilege('authenticated', 'public.wished_offers()', 'execute')
  and not has_function_privilege('service_role', 'public.wished_offers()', 'execute'),
  'wished_offers() kept its privileges');
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prosecdef
     and p.proname in ('similar_shelves', 'wished_offers', 'user_books_condition')),
  0, 'every one of them runs with the caller''s own rights');
select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public'
     and c.relname in ('trade_board', 'trade_board_counts', 'trade_cards', 'shelf_entries')
     and not coalesce(c.reloptions @> array['security_invoker=true'], false)),
  0, 'the views run with the caller''s own rights too');

-- ---------------------------------------------------------------------------
-- the condition of the reader's own copy: signed in as Boban
-- ---------------------------------------------------------------------------
set local role authenticated;
select pg_temp.sign_in('1');

select throws_ok(
  $$ update public.user_books set condition = 'good'
     where user_id = auth.uid() and book_id = '10000000-0000-4000-8000-000000000001' $$,
  '23514', null, 'only the three conditions exist');
select throws_ok(
  $$ update public.user_books set available_for_trade = true
     where user_id = auth.uid() and book_id = '10000000-0000-4000-8000-000000000001' $$,
  '23514', null, 'a copy is not offered without a condition');
select lives_ok(
  $$ update public.user_books set available_for_trade = true, condition = 'like_new'
     where user_id = auth.uid() and book_id = '10000000-0000-4000-8000-000000000001' $$,
  'with a condition it is');
select throws_ok(
  $$ update public.user_books set condition = null
     where user_id = auth.uid() and book_id = '10000000-0000-4000-8000-000000000001' $$,
  '23514', null, 'an offered copy does not lose its condition');
select lives_ok(
  $$ update public.user_books set available_for_trade = false
     where user_id = auth.uid() and book_id = '10000000-0000-4000-8000-000000000001' $$,
  'the offer is taken back');
select is(
  (select condition from public.user_books
   where user_id = auth.uid() and book_id = '10000000-0000-4000-8000-000000000001'),
  'like_new', 'and the condition stays with the copy');
select lives_ok(
  $$ update public.user_books set available_for_trade = true
     where user_id = auth.uid() and book_id = '10000000-0000-4000-8000-000000000001' $$,
  'so it is offered again without asking');

-- an offer from before conditions existed
select lives_ok(
  $$ update public.user_books set edition_chosen = not edition_chosen
     where user_id = auth.uid() and book_id = '10000000-0000-4000-8000-000000000004' $$,
  'an old offer without a condition still changes');
select ok(
  (select available_for_trade and condition is null from public.user_books
   where user_id = auth.uid() and book_id = '10000000-0000-4000-8000-000000000004'),
  'and stays an offer');
select lives_ok(
  $$ update public.user_books set condition = 'damaged'
     where user_id = auth.uid() and book_id = '10000000-0000-4000-8000-000000000004' $$,
  'its owner fills the condition in');
select throws_ok(
  $$ update public.user_books set condition = null
     where user_id = auth.uid() and book_id = '10000000-0000-4000-8000-000000000004' $$,
  '23514', null, 'from then on it is required there too');

select throws_ok(
  $$ insert into public.user_books (user_id, book_id, status, available_for_trade) values
     (auth.uid(), '10000000-0000-4000-8000-000000000015', 'owned', true) $$,
  '23514', null, 'a new copy is not offered without a condition either');
insert into public.user_books (user_id, book_id, status, condition) values
  (auth.uid(), '10000000-0000-4000-8000-000000000015', 'wishlist', 'used');
select is(
  (select condition from public.user_books
   where user_id = auth.uid() and book_id = '10000000-0000-4000-8000-000000000015'),
  null, 'a wish has no copy, so no condition');

-- ---------------------------------------------------------------------------
-- offering a copy to a reader who wants it: Nikola wishes for Dina
-- ---------------------------------------------------------------------------
select lives_ok(
  $$ update public.user_books set available_for_trade = false, condition = null
     where user_id = auth.uid() and book_id = '10000000-0000-4000-8000-000000000001' $$,
  'a copy that is not offered may have no condition');
select throws_ok(
  $$ insert into public.trade_requests (requester_id, owner_id, book_id, initiator) values
     ('00000000-0000-4000-8000-000000000005', auth.uid(), '10000000-0000-4000-8000-000000000001', 'owner') $$,
  '42501', null, 'and cannot be offered to a reader like that');
update public.user_books set condition = 'used'
where user_id = auth.uid() and book_id = '10000000-0000-4000-8000-000000000001';
select lives_ok(
  $$ insert into public.trade_requests (requester_id, owner_id, book_id, initiator) values
     ('00000000-0000-4000-8000-000000000005', auth.uid(), '10000000-0000-4000-8000-000000000001', 'owner') $$,
  'once the condition is known it can');

-- ---------------------------------------------------------------------------
-- shelf_entries and trade_cards
-- ---------------------------------------------------------------------------
select is(
  (select condition from public.shelf_entries
   where user_id = auth.uid() and book_id = '10000000-0000-4000-8000-000000000002'),
  'used', 'the shelf tells the condition');
select is(
  (select row(book_condition, offered_condition)::text from public.trade_cards
   where id = '20000000-0000-4000-8000-000000000002'),
  '(used,damaged)', 'a trade shows the condition of both copies, as it is now');
select is(
  (select row(book_cover_c1, book_cover_c2, offered_cover_c1)::text from public.trade_cards
   where id = '20000000-0000-4000-8000-000000000002'),
  (select row(b.cover_c1, b.cover_c2, o.cover_c1)::text from public.books b, public.books o
   where b.id = '10000000-0000-4000-8000-000000000009'
     and o.id = '10000000-0000-4000-8000-000000000004'),
  'and the colours of both covers');
select public.complete_trade('20000000-0000-4000-8000-000000000002');
select is(
  (select row(book_kept, book_condition, offered_kept, offered_condition)::text
   from public.trade_cards where id = '20000000-0000-4000-8000-000000000002'),
  '(t,used,f,)', 'a copy that its reader gave away is not kept any more');
update public.trade_requests set status = 'declined'
where id = '20000000-0000-4000-8000-000000000001';
select is(
  (select row(book_kept, book_condition, offered_kept, offered_condition)::text
   from public.trade_cards where id = '20000000-0000-4000-8000-000000000001'),
  '(f,,f,)', 'a trade that ended says nothing about the copies');

-- ---------------------------------------------------------------------------
-- trade_board and trade_board_counts
-- ---------------------------------------------------------------------------
select pg_temp.sign_in('4');
select is(
  (select r ->> 'condition' from public.trade_board tb, jsonb_array_elements(tb.readers) r
   where tb.kind = 'offers' and tb.book_id = '10000000-0000-4000-8000-000000000002'
     and r ->> 'username' = 'boban'),
  'used', 'the board tells the condition of every offered copy');
select ok(
  (select tb.genres = b.genres and tb.cover_c1 is not distinct from b.cover_c1
          and tb.cover_c2 is not distinct from b.cover_c2 and tb.pages is not distinct from b.pages
   from public.trade_board tb join public.books b on b.id = tb.book_id
   where tb.kind = 'offers' and tb.book_id = '10000000-0000-4000-8000-000000000002'),
  'and the genres, colours and pages of the book');
select set_eq(
  $$ select kind, book_count from public.trade_board_counts where genre is null $$,
  $$ select kind, count(*)::int from public.trade_board group by kind $$,
  'the counts match the lists the reader sees');
select set_eq(
  $$ select genre, book_count from public.trade_board_counts
     where kind = 'offers' and genre is not null $$,
  $$ select g, count(*)::int from public.trade_board tb, unnest(tb.genres) g
     where tb.kind = 'offers' group by g $$,
  'also per genre');

-- ---------------------------------------------------------------------------
-- wished_offers(): Boban wishes for Solaris, which Marko offers as like new
-- ---------------------------------------------------------------------------
select pg_temp.sign_in('1');
select is(
  (select condition from public.wished_offers()
   where id = '10000000-0000-4000-8000-000000000013'),
  'like_new', 'an offered wish tells the condition');

-- ---------------------------------------------------------------------------
-- similar_shelves()
-- ---------------------------------------------------------------------------
select is(
  (select count(*)::int from public.similar_shelves(
     array['00000000-0000-4000-8000-000000000003']::uuid[]) where shared),
  (select shared_count from public.similar_readers() where username = 'marko_sf'),
  'as many shared books as similar_readers() counts');
select is(
  (select array_agg(shared) from public.similar_shelves(
     array['00000000-0000-4000-8000-000000000003']::uuid[])),
  (select array_agg(shared order by shared desc) from public.similar_shelves(
     array['00000000-0000-4000-8000-000000000003']::uuid[])),
  'the shared books come first');
select is_empty(
  $$ select 1 from public.similar_shelves(array['00000000-0000-4000-8000-000000000003']::uuid[]) s
     join public.user_books ub on ub.book_id = s.id and ub.user_id = s.reader_id
     where ub.status = 'wishlist' and not s.shared $$,
  'a wish only counts when it is shared');
select is(
  (select array_agg(n) from (
     select count(*)::int as n from public.similar_shelves(array[
       '00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000003',
       '00000000-0000-4000-8000-000000000003']::uuid[], 2) group by reader_id) s),
  array[2, 2], 'at most as many books as asked for, each reader once');
select is_empty(
  $$ select 1 from public.similar_shelves(array[]::uuid[]) $$, 'nobody asked for, nothing back');

reset role;
select * from finish();
rollback;
