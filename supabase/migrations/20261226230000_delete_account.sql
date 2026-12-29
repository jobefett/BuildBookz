-- A reader deletes their own account, at once and for good. Everything that is theirs hangs on the
-- profile and goes with it (shelves, reviews, friendships, trades, messages); an edition they
-- described stays in the catalogue, without them.

create function public.delete_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise sqlstate 'PT401' using message = 'signed_out';
  end if;

  -- The page asks for the password and signs in with it. A session keeps the time of that sign-in
  -- through every refresh, so one that was left open somewhere cannot delete the account.
  if not exists (
    select 1
    from jsonb_array_elements(coalesce(auth.jwt() -> 'amr', '[]'::jsonb)) as step
    where step ->> 'method' = 'password'
      and to_timestamp((step ->> 'timestamp')::bigint) > now() - interval '5 minutes'
  ) then
    raise sqlstate 'PT403' using message = 'sign_in_again';
  end if;

  -- Only the Storage API removes files. The page does it first; without this rule a picture could
  -- stay behind with nobody left to remove it.
  if exists (
    select 1 from storage.objects o
    where o.bucket_id = 'avatars' and (storage.foldername(o.name))[1] = me::text
  ) then
    raise sqlstate 'PT409' using message = 'picture_left';
  end if;

  delete from auth.users where id = me;
end;
$$;

comment on function public.delete_account() is
  'Deletes the caller''s account and everything that is theirs; asks for a sign-in with the password within 5 minutes.';

revoke all on function public.delete_account() from public, anon, service_role;
grant execute on function public.delete_account() to authenticated;
