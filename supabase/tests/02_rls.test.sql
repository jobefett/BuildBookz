-- Row level security: public reading, owner-only writing, books read-only for clients.
-- Readers from the seed: Boban ...0001, Ana ...0002. Books: Dina ...0001, Mali princ ...0014.
begin;
select plan(30);

-- ---------------------------------------------------------------------------
-- guest (anon)
-- ---------------------------------------------------------------------------
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);

select ok((select count(*) from public.profiles) = 6, 'guest reads profiles');
select ok((select count(*) from public.books) = 17, 'guest reads books');
select ok((select count(*) from public.user_books) = 41, 'guest reads shelves');
select ok((select count(*) from public.reviews) = 30, 'guest reads reviews');
select ok((select count(*) from public.book_stats) = 17, 'guest reads book_stats');

select throws_ok(
  $$ insert into public.user_books (user_id, book_id, status) values
     ('00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000014', 'owned') $$,
  '42501', null, 'guest cannot add to a shelf');
select throws_ok(
  $$ insert into public.reviews (user_id, book_id, rating) values
     ('00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000014', 5) $$,
  '42501', null, 'guest cannot write a review');
select throws_ok(
  $$ update public.profiles set bio = 'hacked' where id = '00000000-0000-4000-8000-000000000001' $$,
  '42501', null, 'guest cannot edit a profile');
select throws_ok(
  $$ insert into public.books (slug, title) values ('guest-book', 'Guest') $$,
  '42501', null, 'guest cannot add a book to the catalogue');

-- ---------------------------------------------------------------------------
-- signed in as Boban
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}', true);

select lives_ok(
  $$ insert into public.user_books (user_id, book_id, status) values
     ('00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000014', 'owned') $$,
  'Boban adds a book to his own shelf');
select lives_ok(
  $$ update public.user_books set read = true, available_for_trade = true, condition = 'used'
     where user_id = '00000000-0000-4000-8000-000000000001' and book_id = '10000000-0000-4000-8000-000000000014' $$,
  'Boban updates his own shelf entry');
select lives_ok(
  $$ insert into public.reviews (user_id, book_id, rating, body) values
     ('00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000014', 5, 'Divna.') $$,
  'Boban reviews a book');
select lives_ok(
  $$ update public.reviews set rating = 4
     where user_id = '00000000-0000-4000-8000-000000000001' and book_id = '10000000-0000-4000-8000-000000000014' $$,
  'Boban edits his own review');
select lives_ok(
  $$ update public.profiles set bio = 'Nova biografija', city = 'Zemun' where id = '00000000-0000-4000-8000-000000000001' $$,
  'Boban edits his own profile');

-- acting for somebody else
select throws_ok(
  $$ insert into public.user_books (user_id, book_id, status) values
     ('00000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000014', 'wishlist') $$,
  '42501', null, 'Boban cannot add to Ana''s shelf');
select throws_ok(
  $$ insert into public.reviews (user_id, book_id, rating) values
     ('00000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', 1) $$,
  '42501', null, 'Boban cannot write a review as Ana');

-- updates and deletes on Ana's rows match nothing (RLS hides them from the write)
update public.user_books set status = 'wishlist' where user_id = '00000000-0000-4000-8000-000000000002';
delete from public.user_books where user_id = '00000000-0000-4000-8000-000000000002';
update public.reviews set rating = 1 where user_id = '00000000-0000-4000-8000-000000000002';
delete from public.reviews where user_id = '00000000-0000-4000-8000-000000000002';
update public.profiles set bio = 'hacked' where id = '00000000-0000-4000-8000-000000000002';

-- moving a row to someone else fails the WITH CHECK side
select throws_ok(
  $$ update public.profiles set id = '00000000-0000-4000-8000-000000000002' where id = '00000000-0000-4000-8000-000000000001' $$,
  '42501', null, 'Boban cannot change his profile id');
select throws_ok(
  $$ update public.user_books set user_id = '00000000-0000-4000-8000-000000000002'
     where user_id = '00000000-0000-4000-8000-000000000001' $$,
  '42501', null, 'Boban cannot move his shelf entry to Ana');
select throws_ok(
  $$ update public.profiles set created_at = now() where id = '00000000-0000-4000-8000-000000000001' $$,
  '42501', null, 'Boban cannot write protected profile columns');

-- the catalogue stays read-only
select throws_ok(
  $$ insert into public.books (slug, title) values ('my-book', 'Mine') $$,
  '42501', null, 'a reader cannot add books to the catalogue directly');
select throws_ok(
  $$ update public.books set title = 'Changed' where slug = 'dune' $$,
  '42501', null, 'a reader cannot edit catalogue books');
select throws_ok(
  $$ delete from public.books where slug = 'dune' $$,
  '42501', null, 'a reader cannot delete catalogue books');

-- deleting own rows works
select lives_ok(
  $$ delete from public.reviews
     where user_id = '00000000-0000-4000-8000-000000000001' and book_id = '10000000-0000-4000-8000-000000000014' $$,
  'Boban deletes his own review');
select lives_ok(
  $$ delete from public.user_books
     where user_id = '00000000-0000-4000-8000-000000000001' and book_id = '10000000-0000-4000-8000-000000000014' $$,
  'Boban removes a book from his own shelf');

-- ---------------------------------------------------------------------------
-- back as the database owner: Ana's data is untouched, Boban's changes are there
-- ---------------------------------------------------------------------------
reset role;

select is((select count(*)::int from public.user_books where user_id = '00000000-0000-4000-8000-000000000002'), 6,
  'Ana still has all 6 shelf entries');
select is((select count(*)::int from public.user_books where user_id = '00000000-0000-4000-8000-000000000002' and status = 'owned'), 5,
  'Ana''s owned books were not changed to wishlist');
select is((select count(*)::int from public.reviews where user_id = '00000000-0000-4000-8000-000000000002' and rating = 1), 0,
  'Ana''s ratings were not changed');
select is((select count(*)::int from public.reviews where user_id = '00000000-0000-4000-8000-000000000002'), 5,
  'Ana still has all 5 reviews');
select isnt((select bio from public.profiles where id = '00000000-0000-4000-8000-000000000002'), 'hacked',
  'Ana''s profile was not changed');
select is((select city from public.profiles where id = '00000000-0000-4000-8000-000000000001'), 'Zemun',
  'Boban''s own profile change was saved');

select * from finish();
rollback;
