-- How much one reader may ask of lookup-book. The function writes the shared catalogue with the
-- service role and asks Open Library, Wikidata and Wikipedia, so every reader gets a share of it:
-- large enough for a whole collection entered in one go, small enough that no script fills the
-- catalogue or uses up what those sites allow us. The rules themselves (how many, in how long)
-- are in supabase/functions/lookup-book/limits.ts; the database only counts, because the function
-- runs in several workers that share no memory.

create table public.lookup_usage (
  reader_id uuid not null references auth.users (id) on delete cascade,
  kind text not null
    constraint lookup_usage_kind_format check (kind ~ '^[a-z]{1,20}$'),
  -- the length of the period; periods start at whole multiples of it (hours, days in UTC)
  seconds int not null
    constraint lookup_usage_seconds check (seconds between 1 and 86400),
  started_at timestamptz not null,
  used int not null
    constraint lookup_usage_used check (used > 0),
  primary key (reader_id, kind, seconds)
);

comment on table public.lookup_usage is
  'How often a reader used lookup-book in the current period; one row per rule. Written and read only through take_lookup().';

-- the day's total of all readers
create index lookup_usage_total on public.lookup_usage (kind, seconds, started_at);

alter table public.lookup_usage enable row level security;

-- Counts one use and returns 0, or counts nothing and returns the seconds to wait. `rules` is a
-- list of {"seconds", "most", "site"}: at most `most` uses by this reader in a period of that
-- length, and at most `site` by all readers together (optional). Every rule has to allow it.
create function public.take_lookup(reader uuid, kind text, rules jsonb)
returns int
language plpgsql
security invoker
set search_path = ''
as $$
declare
  rule record;
  wait int := 0;
begin
  -- requests of one reader wait for each other, so two at once cannot both take the last use
  perform pg_advisory_xact_lock(
    hashtextextended('lookup_usage:' || take_lookup.reader || ':' || take_lookup.kind, 0));

  for rule in
    select r.seconds, r.most, r.site,
      to_timestamp(floor(extract(epoch from now()) / r.seconds) * r.seconds) as started_at
    from jsonb_to_recordset(take_lookup.rules) as r(seconds int, most int, site int)
  loop
    if exists (
        select 1 from public.lookup_usage u
        where u.reader_id = take_lookup.reader and u.kind = take_lookup.kind
          and u.seconds = rule.seconds and u.started_at = rule.started_at
          and u.used >= rule.most
      )
      or rule.site <= (
        select coalesce(sum(u.used), 0) from public.lookup_usage u
        where u.kind = take_lookup.kind
          and u.seconds = rule.seconds and u.started_at = rule.started_at
      )
    then
      wait := greatest(wait, 1, ceil(extract(epoch from
        rule.started_at + make_interval(secs => rule.seconds) - now()))::int);
    end if;
  end loop;
  if wait > 0 then
    return wait;
  end if;

  insert into public.lookup_usage as u (reader_id, kind, seconds, started_at, used)
  select take_lookup.reader, take_lookup.kind, r.seconds,
    to_timestamp(floor(extract(epoch from now()) / r.seconds) * r.seconds), 1
  from jsonb_to_recordset(take_lookup.rules) as r(seconds int)
  on conflict on constraint lookup_usage_pkey do update
    set used = case when u.started_at = excluded.started_at then u.used + 1 else 1 end,
      started_at = excluded.started_at;
  return 0;
end;
$$;

comment on function public.take_lookup(uuid, text, jsonb) is
  'Counts one use of lookup-book by a reader: 0 when it is allowed, otherwise the seconds to wait. Service role only.';

revoke all on public.lookup_usage from anon, authenticated, service_role;
grant select, insert, update on public.lookup_usage to service_role;
revoke all on function public.take_lookup(uuid, text, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.take_lookup(uuid, text, jsonb) to service_role;
