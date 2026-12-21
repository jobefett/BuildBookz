-- One-time rename of two production accounts (applied to the cloud database on 2026-12-21).
-- Locally it changes nothing: migrations run before the seed, so no profile exists yet.

-- 1. jobefett → boban / Boban (frees "jobefett")
update public.profiles set username = 'boban', display_name = 'Boban'
where username = 'jobefett';

-- 2. jobefetty → jobefett
update public.profiles set username = 'jobefett', display_name = 'jobefett'
where username = 'jobefetty';

-- 3. the same in Authentication → Users (metadata)
update auth.users u
set raw_user_meta_data = u.raw_user_meta_data
  || jsonb_build_object('username', p.username, 'display_name', p.display_name)
from public.profiles p
where p.id = u.id and p.username in ('boban', 'jobefett');
