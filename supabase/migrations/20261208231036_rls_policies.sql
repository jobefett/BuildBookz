-- Row level security and table privileges.
-- Reading profiles, books, shelves and reviews is public (anon too).
-- Writing is only for the signed-in owner of the row (auth.uid() = user_id).
-- books is written only by the service role (Edge Functions), which bypasses RLS.

-- ---------------------------------------------------------------------------
-- privileges: start from nothing, then grant exactly what the policies need
-- ---------------------------------------------------------------------------

revoke all on public.profiles, public.books, public.user_books, public.reviews from anon, authenticated;
revoke all on public.book_stats from anon, authenticated;

grant select on public.profiles, public.books, public.user_books, public.reviews to anon, authenticated;
grant select on public.book_stats to anon, authenticated;

-- profiles: rows are created by the auth trigger; a user may edit only these columns
grant update (username, display_name, bio, city, avatar_url) on public.profiles to authenticated;

-- shelf and reviews: the key columns (user_id, book_id) are set on insert and never changed
grant insert (user_id, book_id, status, read, available_for_trade, condition, notes) on public.user_books to authenticated;
grant update (status, read, available_for_trade, condition, notes) on public.user_books to authenticated;
grant delete on public.user_books to authenticated;

grant insert (user_id, book_id, rating, body) on public.reviews to authenticated;
grant update (rating, body) on public.reviews to authenticated;
grant delete on public.reviews to authenticated;

revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------------

create policy "Profiles are public"
  on public.profiles for select
  to anon, authenticated
  using (true);

create policy "Users update their own profile"
  on public.profiles for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- ---------------------------------------------------------------------------
-- books (read only for clients)
-- ---------------------------------------------------------------------------

create policy "Books are public"
  on public.books for select
  to anon, authenticated
  using (true);

-- ---------------------------------------------------------------------------
-- user_books
-- ---------------------------------------------------------------------------

create policy "Shelves are public"
  on public.user_books for select
  to anon, authenticated
  using (true);

create policy "Users add books to their own shelf"
  on public.user_books for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users update their own shelf"
  on public.user_books for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users remove books from their own shelf"
  on public.user_books for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- ---------------------------------------------------------------------------
-- reviews
-- ---------------------------------------------------------------------------

create policy "Reviews are public"
  on public.reviews for select
  to anon, authenticated
  using (true);

create policy "Users write their own reviews"
  on public.reviews for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users update their own reviews"
  on public.reviews for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users delete their own reviews"
  on public.reviews for delete
  to authenticated
  using ((select auth.uid()) = user_id);
