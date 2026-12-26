-- A reader is somebody who confirmed their email address: the profile is made at the confirmation.
-- Everything that shows readers starts from a profile, so this one rule holds for the lists,
-- search, counts, the profile page and the sitemap.
--
--  * The username of the sign-up form is not reserved: it goes to the first who confirms. The
--    other one chooses a new name on the welcome page, as before.
--  * An account never confirmed is deleted after 30 days, once a day.

-- Functions the site itself needs and the API does not offer (only `public` is exposed there).
-- Readers may use the schema, because policies and functions that run as the reader call into it.
create schema private;
comment on schema private is 'Functions for policies, triggers and jobs; not exposed by the API.';
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- ---------------------------------------------------------------------------
-- the profile comes with the confirmation
-- ---------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  wanted text := lower(new.raw_user_meta_data ->> 'username');
  -- never from the email address: profiles are public
  name text := coalesce(
    nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''),
    nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''));
begin
  if new.email_confirmed_at is null then
    return new;
  end if;

  if wanted ~ '^[a-z0-9._]{3,30}$' then
    insert into public.profiles (id, username, display_name)
    values (new.id, wanted, left(coalesce(name, wanted), 60))
    on conflict do nothing;
    if found then
      return new;
    end if;
  end if;

  -- no username, or somebody has it: the reader chooses one on the welcome page
  insert into public.profiles (id, display_name)
  values (new.id, left(coalesce(name, ''), 60))
  on conflict (id) do nothing;
  return new;
end;
$$;

comment on function public.handle_new_user() is
  'Makes the profile of an account whose email address has just been confirmed.';

-- The trigger after insert (on_auth_user_created) stays for accounts that come confirmed: the seed,
-- or sign-in with a provider that vouches for the address.
create trigger on_auth_user_confirmed after update on auth.users
  for each row when (old.email_confirmed_at is null and new.email_confirmed_at is not null)
  execute function public.handle_new_user();

-- the same rule for accounts from before it; whoever has never signed in has nothing but the name
delete from public.profiles p
using auth.users u
where u.id = p.id and u.email_confirmed_at is null and u.last_sign_in_at is null;

-- ---------------------------------------------------------------------------
-- accounts never confirmed
-- ---------------------------------------------------------------------------

create function private.delete_unconfirmed_accounts()
returns int
language plpgsql
security invoker
set search_path = ''
as $$
declare
  deleted int;
begin
  delete from auth.users u
  where u.email_confirmed_at is null
    and u.last_sign_in_at is null
    and u.created_at < now() - interval '30 days';
  get diagnostics deleted = row_count;
  return deleted;
end;
$$;

comment on function private.delete_unconfirmed_accounts() is
  'Deletes accounts whose email address was not confirmed within 30 days; a daily job calls it.';

revoke all on function private.delete_unconfirmed_accounts() from public, anon, authenticated, service_role;

create extension if not exists pg_cron with schema pg_catalog;

select cron.schedule(
  'delete-unconfirmed-accounts', '40 3 * * *', 'select private.delete_unconfirmed_accounts()');
