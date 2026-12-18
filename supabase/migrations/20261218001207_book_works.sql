-- Improvements group 3, item 2: one catalogue book instead of several editions.
--  * books.work_id: the Open Library work an edition belongs to; one row per work.
--  * book_match_key(title, author): title without subtitle + first author, lower case, without
--    accents and punctuation. books.match_key keeps it, so lookup-book can find the same book
--    stored from another Open Library work or from Google Books (a heuristic: two different
--    books with the same title and author would be one).
--  * match_books(items): the stored books matching {title, author} pairs (service role only).
--  * Data: the work of every book on production (from Open Library, 2026-12-18) and the author
--    of "Nova York 2140", stored as "[author not identified]" (the work's author is known).

alter table public.books
  add column work_id text
    constraint books_work_id_format check (work_id ~ '^OL\d{1,12}W$');

create unique index books_work_key on public.books (work_id) where work_id is not null;

create function public.book_match_key(title text, author text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select
    trim(regexp_replace(
      lower(public.immutable_unaccent(split_part(coalesce(title, ''), ':', 1))),
      '[^[:alnum:]]+', ' ', 'g'))
    || '|'
    || trim(regexp_replace(
      lower(public.immutable_unaccent(coalesce(author, ''))),
      '[^[:alnum:]]+', ' ', 'g'));
$$;

comment on function public.book_match_key(text, text) is
  'Title (without subtitle) + first author, lower case, without accents and punctuation.';

alter table public.books
  add column match_key text generated always as (public.book_match_key(title, authors[1])) stored;

create index books_match_key_idx on public.books (match_key);

create function public.match_books(items jsonb)
returns table (
  id uuid,
  slug text,
  isbn13 text,
  external_source text,
  external_id text,
  work_id text,
  match_key text
)
language sql
stable
set search_path = ''
as $$
  select b.id, b.slug, b.isbn13, b.external_source, b.external_id, b.work_id, b.match_key
  from public.books b
  where b.match_key in (
    select public.book_match_key(item ->> 'title', item ->> 'author')
    from jsonb_array_elements(coalesce(items, '[]'::jsonb)) as item
  )
  order by b.created_at, b.id;
$$;

comment on function public.match_books(jsonb) is
  'Stored books whose match_key equals one of the {title, author} pairs, oldest first.';

revoke all on function public.match_books(jsonb) from public, anon, authenticated;
grant execute on function public.match_books(jsonb) to service_role;

-- data: the Open Library work of every book stored so far (production only; the seed has none)
update public.books b
set work_id = w.work_id
from (values
  ('OL1082848M', 'OL108291W'),
  ('OL10936446M', 'OL64225W'),
  ('OL1278016M', 'OL108281W'),
  ('OL1428297M', 'OL81655W'),
  ('OL17569603M', 'OL108284W'),
  ('OL20514437M', 'OL893508W'),
  ('OL22859843M', 'OL1963279W'),
  ('OL2409051M', 'OL108295W'),
  ('OL24961127M', 'OL1963268W'),
  ('OL24975267M', 'OL1963251W'),
  ('OL27080811M', 'OL17417W'),
  ('OL27305728M', 'OL893515W'),
  ('OL28655062M', 'OL108277W'),
  ('OL28806700M', 'OL16518W'),
  ('OL32838419M', 'OL2163649W'),
  ('OL33003710M', 'OL108300W'),
  ('OL35664902M', 'OL17937993W'),
  ('OL47807138M', 'OL46395W'),
  ('OL48061884M', 'OL46373W'),
  ('OL58688990M', 'OL59800W'),
  ('OL660298M', 'OL1963248W'),
  ('OL7500941M', 'OL893414W'),
  ('OL7525229M', 'OL893461W'),
  ('OL7537704M', 'OL108279W'),
  ('OL9513110M', 'OL16487W')
) as w(external_id, work_id)
where b.external_source = 'openlibrary'
  and b.external_id = w.external_id
  and b.work_id is null;

-- data: the edition had only a placeholder author; the work names the real one
update public.books
set authors = array['Kim Stanley Robinson']
where external_source = 'openlibrary'
  and external_id = 'OL35664902M'
  and authors = array['[author not identified]'];
