-- Every auth user must have a profile row. The production database lost the profiles of two
-- confirmed users, so the app showed them as readers without a profile. This recreates any
-- missing row with the same rules as handle_new_user(): the username from sign-up metadata
-- when it is valid and free (first user wins), the display name never from the email.
-- Safe to run on any database: users that already have a profile are left alone.

with missing as (
  select
    u.id,
    u.created_at,
    lower(u.raw_user_meta_data ->> 'username') as wanted,
    u.raw_user_meta_data as meta
  from auth.users u
  where not exists (select 1 from public.profiles p where p.id = u.id)
),
checked as (
  select
    m.*,
    case
      when m.wanted ~ '^[a-z0-9._]{3,30}$'
        and not exists (select 1 from public.profiles p where p.username = m.wanted)
        and row_number() over (partition by m.wanted order by m.created_at) = 1
      then m.wanted
    end as username
  from missing m
)
insert into public.profiles (id, username, display_name)
select
  c.id,
  c.username,
  left(coalesce(
    nullif(btrim(c.meta ->> 'display_name'), ''),
    nullif(btrim(c.meta ->> 'full_name'), ''),
    c.username,
    ''
  ), 60)
from checked c;
