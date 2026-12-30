-- Two columns of a shelf the site neither reads nor writes.
alter table public.user_books drop column read, drop column notes;
