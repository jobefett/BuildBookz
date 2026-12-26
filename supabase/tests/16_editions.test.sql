-- Feedback group 5: editions of one book share ratings and wishes, but owners, trades and the
-- description belong to each edition. The seed has two editions of Dune: 'dune' (Serbian; Boban,
-- Ana and Marko) and 'dune-1978' (English; Milica). The tests add a third one, 'dune-ace'.
begin;
select plan(63);

create function pg_temp.act_as(name text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object(
    'sub', (select id from public.profiles where username = name), 'role', 'authenticated')::text, true);
end $$;
create function pg_temp.book(name text) returns uuid language sql security definer as
  $$ select id from public.books where slug = name $$;
create function pg_temp.reader(name text) returns uuid language sql security definer as
  $$ select id from public.profiles where username = name $$;
create function pg_temp.shelf(name text) returns text[] language sql as $$
  select array_agg(b.slug || ' ' || ub.status order by b.slug)
  from public.user_books ub join public.books b on b.id = ub.book_id
  where ub.user_id = pg_temp.reader(name) and b.story_id = pg_temp.book('dune') $$;
grant execute on all functions in schema pg_temp to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- a story and its editions
-- ---------------------------------------------------------------------------
insert into public.books (slug, title, authors, publisher, published_year, language, story_id)
  values ('dune-ace', 'Dune', array['Frank Herbert'], 'Ace', 1990, 'en', pg_temp.book('dune-1978'));
insert into public.books (slug, title) values ('lonely', 'Lonely');

select is((select story_id from public.books where slug = 'lonely'), pg_temp.book('lonely'),
  'a book without a story is the first edition of its own');
select is((select story_id from public.books where slug = 'dune-ace'), pg_temp.book('dune'),
  'an edition joined to a later edition points to the first one');
select throws_ok(
  $$ insert into public.books (slug, title, language) values ('bad', 'Bad', 'English') $$,
  '23514', null, 'the language is a code');
select throws_ok(
  $$ insert into public.books (slug, title, story_id) values ('bad', 'Bad', gen_random_uuid()) $$,
  null, null, 'a story must exist');

-- ---------------------------------------------------------------------------
-- counts
-- ---------------------------------------------------------------------------
select is(
  (select row(owner_count, story_owner_count, for_trade_count, story_for_trade_count, edition_count)::text
   from public.book_stats where book_id = pg_temp.book('dune')),
  '(3,4,1,1,2)', 'owners and offers are counted per edition and per story');
select is(
  (select row(owner_count, story_owner_count, for_trade_count, story_for_trade_count, edition_count)::text
   from public.book_stats where book_id = pg_temp.book('dune-1978')),
  '(1,4,0,1,2)', 'the other edition has its own owners and the same story');
select is(
  (select array_agg(distinct row(wishlist_count, review_count, avg_rating)::text)
   from public.book_stats
   where book_id in (pg_temp.book('dune'), pg_temp.book('dune-1978'), pg_temp.book('dune-ace'))),
  (select array[row(
      (select count(*) from public.user_books where status = 'wishlist' and book_id = pg_temp.book('dune')),
      count(*), round(avg(rating), 2))::text]
   from public.reviews where book_id = pg_temp.book('dune')),
  'wishes and ratings are the same for every edition');
select is(
  (select array_agg(slug || ' ' || listed || ' ' || lead order by slug)
   from public.book_cards where story_id = pg_temp.book('dune')),
  array['dune true true', 'dune-1978 true false', 'dune-ace false false'],
  'editions somebody has are listed; the one with most owners stands for the story');

-- ---------------------------------------------------------------------------
-- shelves: one wish per story, several copies allowed
-- ---------------------------------------------------------------------------
set local role authenticated;
select pg_temp.act_as('milica');
select throws_ok(
  $$ insert into public.user_books (user_id, book_id, status)
     values (auth.uid(), pg_temp.book('dune'), 'wishlist') $$,
  '23505', null, 'a reader who has an edition cannot wish for the book');
select lives_ok(
  $$ insert into public.user_books (user_id, book_id, status, edition_chosen)
     values (auth.uid(), pg_temp.book('dune-ace'), 'owned', true) $$,
  'a reader may own two editions');
select is((select count(*)::int from public.shelf_entries
   where user_id = auth.uid() and slug like 'dune%' and rating is not distinct from
     (select rating from public.reviews where user_id = auth.uid() and story_id = pg_temp.book('dune'))),
  2, 'both copies show the reader''s one rating');
select is((select array_agg(distinct edition_count) from public.shelf_entries
   where user_id = auth.uid() and slug like 'dune%'), array[3],
  'shelf entries know how many editions readers have');
delete from public.user_books where user_id = auth.uid() and book_id = pg_temp.book('dune-ace');

select pg_temp.act_as('nikola.r');
select is(pg_temp.shelf('nikola.r'), array['dune wishlist'], 'nikola.r wishes for Dune');
select throws_ok(
  $$ insert into public.user_books (user_id, book_id, status)
     values (auth.uid(), pg_temp.book('dune-1978'), 'wishlist') $$,
  '23505', null, 'one wish per story');
select results_eq(
  $$ select b.slug, s.status, e.slug
     from public.shelf_statuses(array[pg_temp.book('dune'), pg_temp.book('dune-1978'), pg_temp.book('lonely')]) s
     join public.books b on b.id = s.book_id join public.books e on e.id = s.edition_id order by 1 $$,
  $$ values ('dune', 'wishlist', 'dune'), ('dune-1978', 'wishlist', 'dune') $$,
  'shelf_statuses() counts every edition');
select lives_ok(
  $$ insert into public.user_books (user_id, book_id, status) values (auth.uid(), pg_temp.book('dune-1978'), 'owned') $$,
  'nikola.r gets another edition');
select is(pg_temp.shelf('nikola.r'), array['dune-1978 owned'], 'the wish is fulfilled by any edition');
select is((select edition_chosen from public.user_books
   where user_id = auth.uid() and book_id = pg_temp.book('dune-1978')), false,
  'the edition counts as not chosen until the reader says so');
select is((select array_agg(status) from public.shelf_statuses(array[pg_temp.book('dune')])),
  array['owned'], 'having any edition is having the book');

-- ---------------------------------------------------------------------------
-- one rating per story
-- ---------------------------------------------------------------------------
select pg_temp.act_as('boban');
select throws_ok(
  $$ insert into public.reviews (user_id, book_id, rating) values (auth.uid(), pg_temp.book('dune-1978'), 2) $$,
  '23505', null, 'a second edition cannot be rated separately');
select throws_ok(
  $$ update public.reviews set story_id = pg_temp.book('drina') where user_id = auth.uid() $$,
  '42501', null, 'clients cannot write story_id');

-- ---------------------------------------------------------------------------
-- change_edition()
-- ---------------------------------------------------------------------------
reset role;
insert into public.trade_requests (id, requester_id, owner_id, book_id, gift)
  values ('30000000-0000-4000-8000-000000000091', pg_temp.reader('jelena'), pg_temp.reader('ana.cita'),
    pg_temp.book('dune'), true);
insert into public.trade_requests (id, requester_id, owner_id, book_id, offered_book_id)
  values ('30000000-0000-4000-8000-000000000092', pg_temp.reader('ana.cita'), pg_temp.reader('marko_sf'),
    pg_temp.book('solaris'), pg_temp.book('dune'));
select ok(
  has_function_privilege('authenticated', 'public.change_edition(uuid, uuid)', 'execute')
  and not has_function_privilege('anon', 'public.change_edition(uuid, uuid)', 'execute')
  and has_function_privilege('authenticated', 'public.shelf_statuses(uuid[])', 'execute')
  and not has_function_privilege('anon', 'public.shelf_statuses(uuid[])', 'execute'),
  'only signed-in readers change editions and ask for statuses');
create temporary table before_change as
  select condition, available_for_trade, created_at from public.user_books
  where user_id = pg_temp.reader('ana.cita') and book_id = pg_temp.book('dune');
grant select on before_change to authenticated;

set local role authenticated;
select pg_temp.act_as('ana.cita');
select throws_ok($$ select public.change_edition(pg_temp.book('lonely'), pg_temp.book('dune')) $$,
  'P0002', null, 'the copy must be on the reader''s shelf');
select throws_ok($$ select public.change_edition(pg_temp.book('dune'), pg_temp.book('drina')) $$,
  '22023', null, 'only to an edition of the same book');
select lives_ok($$ select public.change_edition(pg_temp.book('dune'), pg_temp.book('dune')) $$,
  'confirming the edition the site picked');
select is((select edition_chosen from public.user_books
   where user_id = auth.uid() and book_id = pg_temp.book('dune')), true, 'the edition is chosen now');
select lives_ok($$ select public.change_edition(pg_temp.book('dune'), pg_temp.book('dune-1978')) $$,
  'ana.cita changes the edition of her copy');
select is(pg_temp.shelf('ana.cita'), array['dune-1978 owned'], 'the copy moved');
select results_eq(
  $$ select condition, available_for_trade, created_at from public.user_books
     where user_id = auth.uid() and book_id = pg_temp.book('dune-1978') $$,
  $$ select * from before_change $$, 'with its condition, offer and date');
select is((select b.slug from public.reviews r join public.books b on b.id = r.book_id
   where r.user_id = auth.uid() and r.story_id = pg_temp.book('dune')), 'dune-1978',
  'the review follows the copy');
select is((select book_id from public.trade_requests where id = '30000000-0000-4000-8000-000000000091'),
  pg_temp.book('dune-1978'), 'a request for the copy follows it');
select is((select offered_book_id from public.trade_requests where id = '30000000-0000-4000-8000-000000000092'),
  pg_temp.book('dune-1978'), 'a request that offers the copy follows it');
select is((select row(book_publisher, book_year)::text from public.trade_cards
   where id = '30000000-0000-4000-8000-000000000091'), '(Berkley,1978)',
  'a trade names the edition');
select is((select count(*)::int from public.user_books ub
   where ub.user_id = pg_temp.reader('boban') and ub.book_id = pg_temp.book('dune')), 1,
  'nobody else''s copy moved');
insert into public.user_books (user_id, book_id, status) values (auth.uid(), pg_temp.book('dune'), 'owned');
select throws_ok($$ select public.change_edition(pg_temp.book('dune'), pg_temp.book('dune-1978')) $$,
  '23505', null, 'not to an edition the reader already has');

-- ---------------------------------------------------------------------------
-- trades: an offer names an edition, a wish is for any
-- ---------------------------------------------------------------------------
reset role;
delete from public.user_books where user_id = pg_temp.reader('nikola.r') and story_id = pg_temp.book('dune');
insert into public.user_books (user_id, book_id, status)
  values (pg_temp.reader('nikola.r'), pg_temp.book('dune'), 'wishlist'),
         (pg_temp.reader('jelena'), pg_temp.book('dune-ace'), 'wishlist');
update public.user_books set available_for_trade = true, condition = 'used'
  where user_id = pg_temp.reader('milica') and book_id = pg_temp.book('dune-1978');

set local role anon;
select set_config('request.jwt.claims', '', true);
select results_eq(
  $$ select slug, reader_count from public.trade_board where kind = 'offers' and story_id = pg_temp.book('dune') $$,
  $$ values ('dune-1978', 2) $$, 'offers stand under their edition');
select is((select row(count(*), sum(reader_count))::text from public.trade_board
   where kind = 'wanted' and story_id = pg_temp.book('dune')), '(1,2)',
  'wishes for one story stand together');

set local role authenticated;
select pg_temp.act_as('nikola.r');
select results_eq(
  $$ select slug, owner_username, other_owners from public.wished_offers() where slug like 'dune%' $$,
  $$ values ('dune-1978', 'milica', 0) $$, 'an offer of any edition answers a wish');
select pg_temp.act_as('milica');
select lives_ok(
  $$ insert into public.trade_requests (requester_id, owner_id, book_id, initiator, gift)
     values (pg_temp.reader('nikola.r'), auth.uid(), pg_temp.book('dune-1978'), 'owner', true) $$,
  'an owner offers their edition to a reader who wishes for the book');
select throws_ok(
  $$ insert into public.trade_requests (requester_id, owner_id, book_id, initiator, gift)
     values (pg_temp.reader('marko_sf'), auth.uid(), pg_temp.book('dune-1978'), 'owner', true) $$,
  '42501', null, 'but not to a reader who does not');
select pg_temp.act_as('nikola.r');
update public.trade_requests set status = 'accepted'
  where requester_id = auth.uid() and owner_id = pg_temp.reader('milica');
select lives_ok(
  $$ select public.complete_trade((select id from public.trade_requests
     where requester_id = auth.uid() and owner_id = pg_temp.reader('milica'))) $$, 'nikola.r gets the book');
select is(pg_temp.shelf('nikola.r'), array['dune-1978 owned'],
  'the edition that arrived replaces the wish');
select is((select edition_chosen from public.user_books
   where user_id = auth.uid() and book_id = pg_temp.book('dune-1978')), true,
  'and it is the right one');
select throws_ok(
  $$ insert into public.trade_requests (requester_id, owner_id, book_id, offered_book_id)
     values (auth.uid(), pg_temp.reader('milica'), pg_temp.book('dune-1978'), pg_temp.book('dune-1978')) $$,
  '23514', null, 'a book is not offered for itself');

-- ---------------------------------------------------------------------------
-- comparing shelves
-- ---------------------------------------------------------------------------
select pg_temp.act_as('milica');
select ok(
  (select shared_count from public.similar_readers() where username = 'boban') >= 1,
  'readers with different editions of Dune share it');
select is((select shared from public.similar_shelves(array[pg_temp.reader('boban')]) where slug = 'dune'),
  true, 'their shelves show it as shared');
select is((select count(*)::int from public.recommended_books() where slug like 'dune%'), 0,
  'a book is not recommended to a reader who has another edition');
select pg_temp.act_as('jelena');
select is((select count(*)::int from public.recommended_books() where slug like 'dune%'), 0,
  'nor to one who wishes for it');
reset role;
select is((select count(*)::int from public.similar_books(pg_temp.book('dune')) where slug like 'dune%'), 0,
  'an edition is not similar to its other editions');
select ok((select count(*) from public.similar_books(pg_temp.book('foundation')) where slug like 'dune%') <= 1,
  'a story is similar once');

-- ---------------------------------------------------------------------------
-- editions entered by hand, remembered titles
-- ---------------------------------------------------------------------------
insert into public.books (slug, title, story_id, external_source, added_by)
  values ('dune-mine', 'Dina', pg_temp.book('dune'), 'manual', pg_temp.reader('milica'));
insert into public.user_books (user_id, book_id, status)
  values (pg_temp.reader('milica'), pg_temp.book('dune-mine'), 'owned');
set local role service_role;
select is(public.may_correct_edition(pg_temp.book('dune-mine'), pg_temp.reader('milica')), true,
  'the reader who entered an edition may correct it');
select is(public.may_correct_edition(pg_temp.book('dune-mine'), pg_temp.reader('boban')), false,
  'another reader may not');
select is(public.may_correct_edition(pg_temp.book('dune-1978'), pg_temp.reader('milica')), false,
  'editions from a source are not corrected');
reset role;
set local role authenticated;
select pg_temp.act_as('milica');
select is(public.can_correct_edition(pg_temp.book('dune-mine')), true,
  'a reader asks about an edition they entered');
select is(public.can_correct_edition(pg_temp.book('dune-1978')), false,
  'and about one from a source');
select pg_temp.act_as('boban');
select is(public.can_correct_edition(pg_temp.book('dune-mine')), false,
  'the answer is about the reader who asks');
reset role;
set local role service_role;
select lives_ok(
  $$ insert into public.title_lookups (title, original_title, author) values ('dina', 'Dune', 'Frank Herbert') $$,
  'lookup-book remembers a Serbian title');
select lives_ok(
  $$ insert into public.title_lookups (title, author) values ('covek praznih saka', 'Ursula K. Le Guin') $$,
  'also when only the author is known');
select throws_ok(
  $$ insert into public.title_lookups (title, original_title) values ('zemljomorje', 'Earthsea') $$,
  '23514', null, 'but not a title without its author');
select throws_ok(
  $$ update public.title_lookups set work_id = 'OL1M' where title = 'dina' $$,
  '23514', null, 'the work is an Open Library work, not an edition');
reset role;
insert into public.user_books (user_id, book_id, status)
  values (pg_temp.reader('jelena'), pg_temp.book('dune-mine'), 'owned');
select is(public.may_correct_edition(pg_temp.book('dune-mine'), pg_temp.reader('milica')), false,
  'nor once another reader has it');
select ok(
  not has_function_privilege('authenticated', 'public.may_correct_edition(uuid, uuid)', 'execute')
  and not has_function_privilege('anon', 'public.can_correct_edition(uuid)', 'execute')
  and not has_table_privilege('authenticated', 'public.title_lookups', 'select')
  and not has_table_privilege('anon', 'public.title_lookups', 'select')
  and not has_table_privilege('authenticated', 'public.books', 'insert')
  and not has_any_column_privilege('authenticated', 'public.books', 'update'),
  'clients neither write books nor read the remembered titles');

select ok(
  (select search_vector @@ to_tsquery('simple', 'dune:*') and title = 'Dina'
   from public.books where slug = 'dune'),
  'an edition is found by the title Open Library gives the work, too');

select * from finish();
rollback;
