-- Phase 4: profile privacy fix and the avatar storage bucket.

-- ---------------------------------------------------------------------------
-- 1. New profiles no longer take the display name from the email address.
--    Profiles are public, so the part of the email before "@" must not leak.
--    Fallback order: display_name from sign-up metadata, full_name (OAuth),
--    the chosen username, otherwise an empty string.
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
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
      nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''),
      nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''),
      wanted,
      ''
    ), 60)
  );
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Avatars: a public bucket; every user writes only inside the folder named
--    after their own id ("<user id>/<file>"). Reading goes through public URLs.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 1048576, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy "avatars: owners read their folder"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "avatars: owners upload into their folder"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "avatars: owners update their files"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "avatars: owners delete their files"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
