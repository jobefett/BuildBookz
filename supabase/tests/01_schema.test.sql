-- Schema shape, constraints, triggers and the book_stats view.
begin;
select plan(24);

-- every app table has RLS switched on
select ok((select relrowsecurity from pg_class where oid = 'public.profiles'::regclass), 'RLS on profiles');
select ok((select relrowsecurity from pg_class where oid = 'public.books'::regclass), 'RLS on books');
select ok((select relrowsecurity from pg_class where oid = 'public.user_books'::regclass), 'RLS on user_books');
select ok((select relrowsecurity from pg_class where oid = 'public.reviews'::regclass), 'RLS on reviews');
select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity),
  0, 'no table in public without RLS');

-- constraints
select throws_ok(
  $$ insert into public.reviews (user_id, book_id, rating) values
     ('00000000-0000-4000-8000-000000000006', '10000000-0000-4000-8000-000000000001', 6) $$,
  '23514', null, 'rating above 5 is rejected');
select throws_ok(
  $$ insert into public.reviews (user_id, book_id, rating) values
     ('00000000-0000-4000-8000-000000000006', '10000000-0000-4000-8000-000000000001', 0) $$,
  '23514', null, 'rating below 1 is rejected');
select throws_ok(
  $$ insert into public.reviews (user_id, book_id, rating) values
     ('00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 3) $$,
  '23505', null, 'only one review per reader per book');
select throws_ok(
  $$ insert into public.user_books (user_id, book_id, status) values
     ('00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'owned') $$,
  '23505', null, 'a book is on a shelf only once');
select throws_ok(
  $$ insert into public.user_books (user_id, book_id, status) values
     ('00000000-0000-4000-8000-000000000006', '10000000-0000-4000-8000-000000000001', 'borrowed') $$,
  '23514', null, 'status is owned or wishlist');
select throws_ok(
  $$ insert into public.user_books (user_id, book_id, status, available_for_trade) values
     ('00000000-0000-4000-8000-000000000006', '10000000-0000-4000-8000-000000000012', 'wishlist', true) $$,
  '23514', null, 'a wishlist book cannot be offered for trade');
select throws_ok(
  $$ update public.profiles set username = 'Boban!' where id = '00000000-0000-4000-8000-000000000001' $$,
  '23514', null, 'username must be lowercase letters, digits, dot or underscore');
select throws_ok(
  $$ update public.profiles set username = 'marko_sf' where id = '00000000-0000-4000-8000-000000000001' $$,
  '23505', null, 'usernames are unique');
select throws_ok(
  $$ insert into public.books (slug, title, isbn13) values ('test-book', 'Test', '12345') $$,
  '23514', null, 'isbn13 has exactly 13 digits');

-- confirmed account -> profile (username from metadata when valid and free)
insert into auth.users (id, email_confirmed_at, email, raw_user_meta_data)
values ('20000000-0000-4000-8000-000000000001', now(), 'new@example.test', '{"username":"Nova.Citateljka","display_name":"Nova"}');
select results_eq(
  $$ select username, display_name from public.profiles where id = '20000000-0000-4000-8000-000000000001' $$,
  $$ values ('nova.citateljka'::text, 'Nova'::text) $$,
  'a confirmed account gets a profile with the lowercased username');

insert into auth.users (id, email_confirmed_at, email, raw_user_meta_data)
values ('20000000-0000-4000-8000-000000000002', now(), 'taken@example.test', '{"username":"boban"}');
select results_eq(
  $$ select username, display_name from public.profiles where id = '20000000-0000-4000-8000-000000000002' $$,
  $$ values (null::text, ''::text) $$,
  'a taken username is left empty and the name never comes from the e-mail');

insert into auth.users (id, email_confirmed_at, email, raw_user_meta_data)
values ('20000000-0000-4000-8000-000000000003', now(), 'secret.name@example.test', '{"username":"free.name"}');
select results_eq(
  $$ select username, display_name from public.profiles where id = '20000000-0000-4000-8000-000000000003' $$,
  $$ values ('free.name'::text, 'free.name'::text) $$,
  'without a display name the profile shows the chosen username');

-- timestamps
select ok(
  (select updated_at >= created_at from public.profiles where id = '00000000-0000-4000-8000-000000000001'),
  'updated_at is not before created_at');
update public.profiles set created_at = '2000-01-01', bio = 'x' where id = '00000000-0000-4000-8000-000000000002';
select isnt(
  (select created_at::date from public.profiles where id = '00000000-0000-4000-8000-000000000002'),
  '2000-01-01'::date, 'created_at cannot be changed');

-- search vector ignores accents
select results_eq(
  $$ select slug from public.books where search_vector @@ websearch_to_tsquery('simple', public.immutable_unaccent('dervis smrt')) $$,
  $$ values ('dervis'::text) $$,
  'search finds "Derviš i smrt" from "dervis smrt"');
select ok(
  (select count(*) > 0 from public.books where search_vector @@ to_tsquery('simple', 'selimovic')),
  'author search ignores accents');

-- book_stats (Dina: 3 owners, 1 wishlist, 1 for trade, ratings 5/4/5)
select results_eq(
  $$ select owner_count, wishlist_count, for_trade_count, review_count, avg_rating
     from public.book_stats where book_id = '10000000-0000-4000-8000-000000000001' $$,
  $$ values (3, 1, 1, 3, 4.67::numeric) $$,
  'book_stats counts owners, wishlists, trade offers and ratings');
select is(
  (select count(*)::int from public.book_stats),
  (select count(*)::int from public.books),
  'book_stats has one row per book, also for books nobody owns');

-- every confirmed account has a profile (the trigger creates it; a backfill migration restored lost ones)
select is(
  (select count(*) from auth.users u where u.email_confirmed_at is not null
    and not exists (select 1 from public.profiles p where p.id = u.id)),
  0::bigint,
  'every confirmed account has a profile');

select * from finish();
rollback;
