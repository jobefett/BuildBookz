-- BuildBookz MVP schema: profiles, books, user_books, reviews and the book_stats view.
-- RLS policies live in the next migration; RLS itself is enabled here, so nothing is exposed in between.

create extension if not exists pg_trgm with schema extensions;
create extension if not exists unaccent with schema extensions;

-- ---------------------------------------------------------------------------
-- helpers
-- ---------------------------------------------------------------------------

-- unaccent() is only STABLE; an IMMUTABLE wrapper lets us use it in indexes and search vectors.
-- "Andrić" and "Andric" then match the same documents.
create function public.immutable_unaccent(value text)
returns text
language sql
immutable
parallel safe
strict
set search_path = ''
as $$
  select extensions.unaccent('extensions.unaccent'::regdictionary, value)
$$;

-- keeps updated_at current and created_at unchangeable
create function public.touch_timestamps()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  if tg_op = 'UPDATE' then
    new.created_at := old.created_at;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- profiles: one row per auth user, created by a trigger on auth.users
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  -- chosen by the user after sign-up; null until then
  username text unique
    constraint profiles_username_format check (username ~ '^[a-z0-9._]{3,30}$'),
  display_name text not null default ''
    constraint profiles_display_name_length check (char_length(display_name) <= 60),
  bio text
    constraint profiles_bio_length check (char_length(bio) <= 500),
  city text
    constraint profiles_city_length check (char_length(city) <= 60),
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.profiles is 'Public reader profile; id equals auth.users.id.';
comment on column public.profiles.username is 'Lowercase handle (a-z, 0-9, dot, underscore; 3-30). Null until the user picks one.';

create trigger profiles_touch before insert or update on public.profiles
  for each row execute function public.touch_timestamps();

create index profiles_username_trgm on public.profiles using gin (username extensions.gin_trgm_ops);

-- new auth user -> profile row. Username comes from sign-up metadata when it is valid and free.
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  wanted text := lower(new.raw_user_meta_data ->> 'username');
begin
  if wanted is null
    or wanted !~ '^[a-z0-9._]{3,30}$'
    or exists (select 1 from public.profiles p where p.username = wanted) then
    wanted := null;
  end if;

  insert into public.profiles (id, username, display_name)
  values (
    new.id,
    wanted,
    left(coalesce(
      nullif(new.raw_user_meta_data ->> 'display_name', ''),
      nullif(new.raw_user_meta_data ->> 'full_name', ''),
      split_part(new.email, '@', 1),
      ''
    ), 60)
  );
  return new;
end;
$$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- books: one canonical catalogue shared by all readers (written only by the service role)
-- ---------------------------------------------------------------------------

create table public.books (
  id uuid primary key default gen_random_uuid(),
  -- readable URL key, e.g. /sr/books/dune
  slug text not null unique
    constraint books_slug_format check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  isbn13 text unique
    constraint books_isbn13_format check (isbn13 ~ '^[0-9]{13}$'),
  title text not null
    constraint books_title_length check (char_length(title) between 1 and 300),
  authors text[] not null default '{}',
  publisher text,
  published_year integer
    constraint books_published_year_range check (published_year between -3000 and 2100),
  pages integer
    constraint books_pages_positive check (pages > 0),
  cover_url text,
  genres text[] not null default '{}',
  external_source text not null default 'manual'
    constraint books_external_source_values check (external_source in ('openlibrary', 'googlebooks', 'manual')),
  external_id text,
  search_vector tsvector,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.books is 'Canonical book catalogue. Written only by Edge Functions (service role).';

create trigger books_touch before insert or update on public.books
  for each row execute function public.touch_timestamps();

-- title weighs more than authors, authors more than ISBN/publisher; accents are ignored
create function public.books_search_vector()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.search_vector :=
    setweight(to_tsvector('simple'::regconfig, public.immutable_unaccent(coalesce(new.title, ''))), 'A')
    || setweight(to_tsvector('simple'::regconfig, public.immutable_unaccent(array_to_string(new.authors, ' '))), 'B')
    || setweight(to_tsvector('simple'::regconfig, coalesce(new.isbn13, '') || ' ' || public.immutable_unaccent(coalesce(new.publisher, ''))), 'C');
  return new;
end;
$$;

create trigger books_search before insert or update of title, authors, isbn13, publisher on public.books
  for each row execute function public.books_search_vector();

create index books_search_vector_idx on public.books using gin (search_vector);
create index books_title_trgm on public.books using gin (public.immutable_unaccent(lower(title)) extensions.gin_trgm_ops);

-- ---------------------------------------------------------------------------
-- user_books: a reader's shelf (owned / wishlist)
-- ---------------------------------------------------------------------------

create table public.user_books (
  user_id uuid not null references public.profiles (id) on delete cascade,
  book_id uuid not null references public.books (id) on delete cascade,
  status text not null
    constraint user_books_status_values check (status in ('owned', 'wishlist')),
  read boolean not null default false,
  available_for_trade boolean not null default false,
  condition text
    constraint user_books_condition_values check (condition in ('new', 'very_good', 'good', 'worn')),
  notes text
    constraint user_books_notes_length check (char_length(notes) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, book_id),
  -- only a copy you own can be offered for trade
  constraint user_books_trade_requires_owned check (status = 'owned' or not available_for_trade)
);

create trigger user_books_touch before insert or update on public.user_books
  for each row execute function public.touch_timestamps();

create index user_books_book_id_idx on public.user_books (book_id);

-- ---------------------------------------------------------------------------
-- reviews: one per reader per book, rating 1-5
-- ---------------------------------------------------------------------------

create table public.reviews (
  user_id uuid not null references public.profiles (id) on delete cascade,
  book_id uuid not null references public.books (id) on delete cascade,
  rating smallint not null
    constraint reviews_rating_range check (rating between 1 and 5),
  body text
    constraint reviews_body_length check (char_length(body) <= 4000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, book_id)
);

create trigger reviews_touch before insert or update on public.reviews
  for each row execute function public.touch_timestamps();

create index reviews_book_id_idx on public.reviews (book_id);

-- ---------------------------------------------------------------------------
-- book_stats: owners, wishlists, trade offers and ratings per book
-- security_invoker: the view runs with the caller's rights, so table RLS still applies
-- ---------------------------------------------------------------------------

create view public.book_stats
with (security_invoker = true)
as
select
  b.id as book_id,
  coalesce(ub.owner_count, 0) as owner_count,
  coalesce(ub.wishlist_count, 0) as wishlist_count,
  coalesce(ub.for_trade_count, 0) as for_trade_count,
  coalesce(r.review_count, 0) as review_count,
  r.avg_rating
from public.books b
left join (
  select
    book_id,
    count(*) filter (where status = 'owned')::int as owner_count,
    count(*) filter (where status = 'wishlist')::int as wishlist_count,
    count(*) filter (where available_for_trade)::int as for_trade_count
  from public.user_books
  group by book_id
) ub on ub.book_id = b.id
left join (
  select book_id, count(*)::int as review_count, round(avg(rating), 2) as avg_rating
  from public.reviews
  group by book_id
) r on r.book_id = b.id;

comment on view public.book_stats is 'Per-book counts and average rating. Public read through the underlying tables.';

-- RLS on from the very first moment (policies follow in the next migration)
alter table public.profiles enable row level security;
alter table public.books enable row level security;
alter table public.user_books enable row level security;
alter table public.reviews enable row level security;
