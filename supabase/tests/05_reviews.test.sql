-- Reviews and ratings (phase 6): a rating may come without text, text is never blank,
-- any signed-in reader rates any book (no shelf needed), the key columns never change.
-- Readers from the seed: Boban ...0001, Ana ...0002.
begin;
select plan(12);

insert into public.books (id, slug, title)
values ('20000000-0000-4000-8000-000000000001', 'review-test', 'Review test');

-- ---------------------------------------------------------------------------
-- table rules (as the owner of the schema)
-- ---------------------------------------------------------------------------
select throws_ok(
  $$ insert into public.reviews (user_id, book_id, rating, body) values
     ('00000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000001', 4, '') $$,
  '23514', null, 'an empty review text is rejected');
select throws_ok(
  $$ insert into public.reviews (user_id, book_id, rating, body) values
     ('00000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000001', 4, E'  \n\t ') $$,
  '23514', null, 'a whitespace-only review text is rejected');
select throws_ok(
  $$ insert into public.reviews (user_id, book_id, rating) values
     ('00000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000001', 0) $$,
  '23514', null, 'a rating below 1 is rejected');
select ok(
  not exists (select 1 from public.reviews where body is not null and body !~ '[^[:space:]]'),
  'no stored review has blank text');

-- ---------------------------------------------------------------------------
-- signed in as Boban; the test book is not on his shelf
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}', true);

select lives_ok(
  $$ insert into public.reviews (user_id, book_id, rating) values
     ('00000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 3) $$,
  'a reader rates a book that is not on his shelf, without text');
select is(
  (select (review_count, avg_rating)::text from public.book_stats
   where book_id = '20000000-0000-4000-8000-000000000001'),
  '(1,3.00)', 'the rating counts in book_stats');

select lives_ok(
  $$ update public.reviews set rating = 5, body = 'Bolja nego što sam mislio.'
     where user_id = '00000000-0000-4000-8000-000000000001'
       and book_id = '20000000-0000-4000-8000-000000000001' $$,
  'he adds text and changes the rating');
select is(
  (select avg_rating from public.book_stats where book_id = '20000000-0000-4000-8000-000000000001'),
  5.00::numeric, 'the average follows the new rating');

select throws_ok(
  $$ update public.reviews set book_id = '10000000-0000-4000-8000-000000000014'
     where user_id = '00000000-0000-4000-8000-000000000001'
       and book_id = '20000000-0000-4000-8000-000000000001' $$,
  '42501', null, 'a review cannot move to another book');
select throws_ok(
  $$ update public.reviews set created_at = '2000-01-01'
     where user_id = '00000000-0000-4000-8000-000000000001'
       and book_id = '20000000-0000-4000-8000-000000000001' $$,
  '42501', null, 'the review date cannot be changed');

select lives_ok(
  $$ delete from public.reviews
     where user_id = '00000000-0000-4000-8000-000000000001'
       and book_id = '20000000-0000-4000-8000-000000000001' $$,
  'he deletes his rating and review');
select is(
  (select (review_count, avg_rating)::text from public.book_stats
   where book_id = '20000000-0000-4000-8000-000000000001'),
  '(0,)', 'the book has no rating again');

select * from finish();
rollback;
