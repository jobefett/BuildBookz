-- How much one reader may send to others, and how many picture files they may keep. The numbers
-- leave a lively reader alone and stop a script:
--
--    messages          200 an hour, 1000 a day
--    friend requests    30 an hour,  100 a day
--    trade requests     30 an hour,  100 a day (requests and offers together)
--    avatar files        5 at a time (the site keeps one)
--
-- The counting is take_lookup()'s (20261224181506_lookup_limits.sql), with kinds of its own.

comment on table public.lookup_usage is
  'How often a reader used lookup-book, wrote a message or sent a request in the current period; one row per rule. Written and read only through take_lookup().';
comment on function public.take_lookup(uuid, text, jsonb) is
  'Counts one use by a reader (lookup-book, private.limit_writes): 0 when it is allowed, otherwise the seconds to wait.';

-- Trigger arguments: the kind, the most in an hour, the most in a day. A refused row answers
-- with HTTP 429 (PostgREST reads the status from the code PT429) and the seconds to wait.
create function private.limit_writes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  reader uuid := auth.uid();
  wait int;
begin
  -- the seed and migrations write in nobody's name
  if reader is null then
    return new;
  end if;
  wait := public.take_lookup(reader, tg_argv[0], jsonb_build_array(
    jsonb_build_object('seconds', 3600, 'most', tg_argv[1]::int),
    jsonb_build_object('seconds', 86400, 'most', tg_argv[2]::int)));
  if wait > 0 then
    raise exception using errcode = 'PT429', message = 'too_many', detail = wait::text;
  end if;
  return new;
end;
$$;

comment on function private.limit_writes() is
  'Refuses a row when its reader has sent too many of the kind this hour or day.';

revoke all on function private.limit_writes() from public, anon, authenticated, service_role;

create trigger messages_limited before insert on public.messages
  for each row execute function private.limit_writes('message', 200, 1000);
create trigger friendships_limited before insert on public.friendships
  for each row execute function private.limit_writes('friend', 30, 100);
create trigger trade_requests_limited before insert on public.trade_requests
  for each row execute function private.limit_writes('trade', 30, 100);

-- ---------------------------------------------------------------------------
-- avatars
-- ---------------------------------------------------------------------------

-- Security definer, because a policy of storage.objects cannot ask about storage.objects.
create function private.avatar_files()
returns int
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::int from storage.objects o
  where o.bucket_id = 'avatars' and (storage.foldername(o.name))[1] = auth.uid()::text;
$$;

comment on function private.avatar_files() is 'How many avatar files the signed-in reader has.';

revoke all on function private.avatar_files() from public, anon, authenticated, service_role;
grant execute on function private.avatar_files() to authenticated;

alter policy "avatars: owners upload into their folder"
  on storage.objects
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select private.avatar_files()) < 5
  );

-- every text a reader writes has a length
alter table public.profiles
  add constraint profiles_avatar_url_length check (char_length(avatar_url) <= 500);
