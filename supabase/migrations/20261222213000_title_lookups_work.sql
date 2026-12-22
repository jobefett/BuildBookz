-- What lookup-book remembers of a typed title (corrections after feedback group 5):
--  * the work in Open Library, when Wikidata names it, so that the book is found by its id;
--  * an author alone, when articles about them name the title and nobody says which book it is;
--  * titles nobody knew are forgotten, because the search now has more ways to find them.

alter table public.title_lookups
  add column work_id text
    constraint title_lookups_work_format check (work_id ~ '^OL[0-9]+W$'),
  drop constraint title_lookups_both,
  add constraint title_lookups_author check (original_title is null or author is not null);

comment on table public.title_lookups is
  'The book a title in any language belongs to: original title, author and Open Library work; the author alone when only they are known; all null when nothing was found. Written and read only by lookup-book.';

delete from public.title_lookups where original_title is null;
