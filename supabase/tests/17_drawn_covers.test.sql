-- Corrections after group 5: what the app needs to draw the cover of an edition without a
-- picture (books.drawn), and the picture of another edition it may borrow (other_cover_url).
-- The seed has no covers; 'dune' and 'dune-1978' are editions of one book.
begin;
select plan(24);

create function pg_temp.book(name text) returns uuid language sql security definer as
  $$ select id from public.books where slug = name $$;
grant execute on all functions in schema pg_temp to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- books.drawn
-- ---------------------------------------------------------------------------
select is(
  (select drawn from public.books where slug = 'dune'),
  '{"publisher": "Laguna", "year": 2012, "genres": ["science_fiction", "classics"], "cover": null, "cut": false}'::jsonb,
  'an edition without a picture says what its cover is drawn from');
select throws_ok(
  $$ update public.books set other_cover_url = 'http://example.test/a.jpg' where slug = 'dune' $$,
  '23514', null, 'a borrowed cover only over https');
select ok(
  has_column_privilege('service_role', 'public.books', 'other_cover_url', 'update')
  and not has_column_privilege('authenticated', 'public.books', 'other_cover_url', 'update')
  and not has_column_privilege('authenticated', 'public.books', 'other_cover_shown', 'insert'),
  'only the service role borrows covers');

-- ---------------------------------------------------------------------------
-- editions of one book share a picture (as lookup-book writes them)
-- ---------------------------------------------------------------------------
set local role service_role;
insert into public.books (slug, title, authors, story_id, cover_url, cover_c1, cover_c2)
  values ('dune-ace', 'Dune', array['Frank Herbert'], pg_temp.book('dune'),
    'https://covers.openlibrary.org/b/id/1-L.jpg', '#112233', '#445566');
reset role;
select is((select drawn from public.books where slug = 'dune-ace'), null,
  'an edition with a picture is not drawn');
select is(
  (select array_agg(row(slug, other_cover_url, other_cover_shown, cover_c1, cover_c2)::text order by slug)
   from public.books where slug in ('dune', 'dune-1978')),
  array[
    '(dune,https://covers.openlibrary.org/b/id/1-L.jpg,f,#112233,#445566)',
    '(dune-1978,https://covers.openlibrary.org/b/id/1-L.jpg,f,#112233,#445566)'],
  'the first picture of a book reaches its editions without one, with its colours');

set local role service_role;
insert into public.books (slug, title, authors, story_id, external_source)
  values ('dina-2020', 'Dina', array['Frank Herbert'], pg_temp.book('dune'), 'manual');
insert into public.books (slug, title, authors, story_id, external_source, other_cover_url,
    other_cover_shown, cover_c1, cover_c2)
  values ('dina-2021', 'Dina', array['Frank Herbert'], pg_temp.book('dune'), 'manual',
    'https://covers.openlibrary.org/b/id/2-L.jpg', true, '#778899', '#aabbcc');
reset role;
select is(
  (select row(drawn ->> 'cover', drawn ->> 'cut', cover_c1)::text from public.books where slug = 'dina-2020'),
  '(https://covers.openlibrary.org/b/id/1-L.jpg,false,#112233)',
  'a new edition without a picture takes the shade of a stored one');
select is(
  (select row(drawn ->> 'cover', drawn ->> 'cut', cover_c1)::text from public.books where slug = 'dina-2021'),
  '(https://covers.openlibrary.org/b/id/2-L.jpg,true,#778899)',
  'a cover the reader chose is kept and marked');

set local role service_role;
update public.books set other_cover_url = null, other_cover_shown = false, cover_c1 = null, cover_c2 = null
  where slug = 'dina-2021';
reset role;
select is(
  (select row(drawn ->> 'cover', drawn ->> 'cut', cover_c1)::text from public.books where slug = 'dina-2021'),
  '(https://covers.openlibrary.org/b/id/1-L.jpg,false,#112233)',
  'without the chosen cover the shade of the stored one comes back');

set local role service_role;
insert into public.books (slug, title, story_id, cover_url)
  values ('dune-gollancz', 'Dune', pg_temp.book('dune'), 'https://covers.openlibrary.org/b/id/3-L.jpg');
reset role;
select is(
  (select other_cover_url from public.books where slug = 'dune'),
  'https://covers.openlibrary.org/b/id/1-L.jpg', 'a later picture changes nothing');
select throws_ok(
  $$ update public.books set other_cover_shown = true where slug = 'dune-ace' $$,
  '23514', null, 'a borrowed cover needs a picture');
select is((select drawn ->> 'cover' from public.books where slug = 'foundation'), null,
  'another book is not touched');

-- ---------------------------------------------------------------------------
-- every list hands the drawn cover on
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object(
  'sub', (select id from public.profiles where username = 'boban'), 'role', 'authenticated')::text, true);
set local role authenticated;
select is(
  (select count(*)::int from public.book_cards c join public.books b using (id)
   where c.drawn is distinct from b.drawn), 0, 'book_cards');
select isnt((select count(*)::int from public.book_cards where drawn is not null), 0, 'book_cards has some');
select is(
  (select count(*)::int from public.shelf_entries s join public.books b on b.id = s.book_id
   where s.drawn is distinct from b.drawn), 0, 'shelf_entries');
select is(
  (select count(*)::int from public.trade_board t join public.books b on b.id = t.book_id
   where t.drawn is distinct from b.drawn), 0, 'trade_board');
select is(
  (select count(*)::int from public.trade_cards t join public.books b on b.id = t.book_id
   left join public.books o on o.id = t.offered_book_id
   where t.book_drawn is distinct from b.drawn or t.offered_drawn is distinct from o.drawn), 0,
  'trade_cards');
select is(
  (select count(*)::int from public.friends_feed() f join public.books b on b.id = f.book_id
   where f.drawn is distinct from b.drawn), 0, 'friends_feed()');
select is(
  (select count(*)::int from public.friends_books() f join public.books b using (id)
   where f.drawn is distinct from b.drawn), 0, 'friends_books()');
select is(
  (select count(*)::int from public.wished_offers() f join public.books b using (id)
   where f.drawn is distinct from b.drawn), 0, 'wished_offers()');
select is(
  (select count(*)::int from public.recommended_books() f join public.books b using (id)
   where f.drawn is distinct from b.drawn), 0, 'recommended_books()');
select is(
  (select count(*)::int from public.similar_shelves(array(select id from public.profiles)) f
   join public.books b using (id) where f.drawn is distinct from b.drawn), 0, 'similar_shelves()');
set local role anon;
select is(
  (select count(*)::int from public.shelf_previews(array(select id from public.profiles)) f
   join public.books b using (id) where f.drawn is distinct from b.drawn), 0, 'shelf_previews()');
select is(
  (select count(*)::int from public.genre_shelves() f join public.books b using (id)
   where f.drawn is distinct from b.drawn), 0, 'genre_shelves()');
select is(
  (select count(*)::int from public.similar_books(pg_temp.book('foundation')) f
   join public.books b using (id) where f.drawn is distinct from b.drawn), 0, 'similar_books()');
reset role;

select * from finish();
rollback;
