-- Phase 6: reviews and ratings.
-- A review without text is a rating only. Its body is null, never an empty or whitespace-only
-- string, so "written reviews" are simply the rows whose body is not null (book page, profile).
-- RLS and privileges for reviews already exist (rls_policies migration); nothing changes there.

update public.reviews
set body = null
where body is not null and body !~ '[^[:space:]]';

alter table public.reviews
  add constraint reviews_body_not_blank check (body is null or body ~ '[^[:space:]]');

-- the book page lists the written reviews of one book, newest first
create index reviews_book_written_idx on public.reviews (book_id, created_at desc)
  where body is not null;
