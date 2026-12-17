-- Improvements group 5 (trades 2): the "Nude se" / "Traže se" lists of /trades show each book
-- once, with every reader who offers it for trade or wishes for it.
--  * trade_board: one row per kind ('offers' = owned and available for trade, 'wanted' = on a
--    wishlist) and book, with its readers (newest change first) as a JSON array. The signed-in
--    reader's own copies and wishes are left out. Shelves are public, so guests read it too.

create view public.trade_board
with (security_invoker = true)
as
select
  case when ub.status = 'wishlist' then 'wanted' else 'offers' end as kind,
  b.id as book_id,
  b.slug,
  b.title,
  b.authors,
  b.cover_url,
  count(*)::int as reader_count,
  max(ub.updated_at) as updated_at,
  jsonb_agg(
    jsonb_build_object(
      'id', p.id,
      'username', p.username,
      'display_name', p.display_name,
      'city', p.city,
      'avatar_url', p.avatar_url
    )
    order by ub.updated_at desc, p.id
  ) as readers
from public.user_books ub
join public.books b on b.id = ub.book_id
join public.profiles p on p.id = ub.user_id
where p.username is not null
  and (ub.available_for_trade or ub.status = 'wishlist')
  and ub.user_id is distinct from auth.uid()
group by 1, b.id;

comment on view public.trade_board is
  'Books offered for trade (kind offers) or wished for (kind wanted), each once with all its readers; the signed-in reader''s own left out.';

revoke all on public.trade_board from anon, authenticated, service_role;
grant select on public.trade_board to anon, authenticated;
