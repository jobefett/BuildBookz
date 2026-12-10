-- service_role privileges, and local default privileges that match the cloud project.
--
-- The cloud project does not give the API roles (anon, authenticated, service_role) table
-- privileges on tables that migrations create; the local stack does. lookup-book writes
-- `books` as service_role, so on cloud it failed with "permission denied for table books"
-- while every local test passed.
--
--  * service_role gets exactly what lookup-book needs: read and insert `books`.
--  * Every migration grants explicitly. Locally, the default privileges are now as strict as
--    on cloud, so a missing grant fails the local tests too.

revoke all on public.profiles, public.books, public.user_books, public.reviews from service_role;
revoke all on public.book_stats, public.book_cards, public.genre_counts from service_role;

grant select, insert on public.books to service_role;

alter default privileges for role postgres in schema public
  revoke select, insert, update, delete on tables from anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  revoke usage, select, update on sequences from anon, authenticated, service_role;
