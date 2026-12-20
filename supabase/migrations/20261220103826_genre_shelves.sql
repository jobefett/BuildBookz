-- Redesign, step 5 (the pages the prototype does not show): statistics draw every genre as a
-- shelf with its books on it, so the length of a shelf's books is the number of books.

-- ---------------------------------------------------------------------------
-- genre_shelves(size): the books to draw for every genre
--
-- The largest genre gets at most `size` books and the others in proportion, so shelves stay
-- comparable when a genre has more books than fit; a genre with any book gets at least one.
-- book_count is the real number. Listed books only, as genre_counts; the most owned first.
-- ---------------------------------------------------------------------------

create function public.genre_shelves(size int default 40)
returns table (
  genre text,
  book_count int,
  id uuid,
  slug text,
  title text,
  authors text[],
  cover_url text,
  cover_c1 text,
  cover_c2 text,
  pages int
)
language sql
stable
security invoker
set search_path = ''
as $$
  with placed as (
    select
      g.genre,
      c.id,
      count(*) over (partition by g.genre) as books,
      row_number() over (
        partition by g.genre order by c.owner_count desc, c.title, c.id
      ) as place
    from public.book_cards c
    cross join lateral unnest(c.genres) as g(genre)
    where c.listed
  ),
  scale as (
    select least(1, least(greatest(size, 1), 60)::numeric / max(p.books)) as part from placed p
  )
  select
    p.genre,
    p.books::int,
    b.id,
    b.slug,
    b.title,
    b.authors,
    b.cover_url,
    b.cover_c1,
    b.cover_c2,
    b.pages
  from placed p
  cross join scale s
  join public.books b on b.id = p.id
  where p.place <= greatest(1, round(p.books * s.part))
  order by p.books desc, p.genre, p.place;
$$;

comment on function public.genre_shelves(int) is
  'Genres with their number of listed books and the books to draw on each genre''s shelf, in proportion.';

-- ---------------------------------------------------------------------------
-- privileges (functions are executable by PUBLIC by default)
-- ---------------------------------------------------------------------------

revoke all on function public.genre_shelves(int) from public, anon, authenticated, service_role;
grant execute on function public.genre_shelves(int) to anon, authenticated;
