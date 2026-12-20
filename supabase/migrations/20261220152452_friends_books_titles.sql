-- The wall of covers writes a book's title and author where its cover is missing or still on
-- its way, so friends_books() returns them too. A function's columns cannot be changed in
-- place: it is dropped and created again, with the same rows, order and grants.

drop function public.friends_books();

create function public.friends_books()
returns table (
  id uuid,
  title text,
  authors text[],
  cover_url text,
  cover_c1 text,
  cover_c2 text,
  added_at timestamptz
)
language sql
stable
security invoker
set search_path = ''
as $$
  select b.id, b.title, b.authors, b.cover_url, b.cover_c1, b.cover_c2,
    max(ub.created_at) as added_at
  from public.friendships f
  join public.user_books ub
    on ub.user_id = case when f.requester_id = auth.uid() then f.addressee_id else f.requester_id end
  join public.books b on b.id = ub.book_id
  where f.status = 'accepted'
    and auth.uid() in (f.requester_id, f.addressee_id)
    and ub.status = 'owned'
  group by b.id
  order by added_at desc, b.id;
$$;

comment on function public.friends_books() is
  'The books the signed-in reader''s friends own, each once, the newest on a shelf first.';

revoke all on function public.friends_books() from public, anon, authenticated, service_role;
grant execute on function public.friends_books() to authenticated;
