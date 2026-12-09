-- Avatar storage: public bucket, every reader writes only inside their own folder.
-- Readers from the seed: Boban ...0001, Ana ...0002.
begin;
select plan(11);

-- the Storage API allows deletes this way; RLS is what is tested here
select set_config('storage.allow_delete_query', 'true', true);

select results_eq(
  $$ select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'avatars' $$,
  $$ values (true, 1048576::bigint, array['image/webp', 'image/jpeg', 'image/png']::text[]) $$,
  'avatars bucket is public, limited to 1 MiB and to images');

-- a file that belongs to Ana, created as the superuser
insert into storage.objects (bucket_id, name, owner_id)
values ('avatars', '00000000-0000-4000-8000-000000000002/ana.webp', '00000000-0000-4000-8000-000000000002');

-- ---------------------------------------------------------------------------
-- guest
-- ---------------------------------------------------------------------------
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);

select throws_ok(
  $$ insert into storage.objects (bucket_id, name) values ('avatars', '00000000-0000-4000-8000-000000000001/x.webp') $$,
  '42501', null, 'guest cannot upload an avatar');

-- ---------------------------------------------------------------------------
-- Boban (authenticated)
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}', true);

select lives_ok(
  $$ insert into storage.objects (bucket_id, name, owner_id)
     values ('avatars', '00000000-0000-4000-8000-000000000001/me.webp', '00000000-0000-4000-8000-000000000001') $$,
  'reader uploads into their own folder');
select throws_ok(
  $$ insert into storage.objects (bucket_id, name) values ('avatars', '00000000-0000-4000-8000-000000000002/fake.webp') $$,
  '42501', null, 'reader cannot upload into another reader''s folder');
select throws_ok(
  $$ insert into storage.objects (bucket_id, name) values ('avatars', 'loose.webp') $$,
  '42501', null, 'reader cannot upload outside any folder');

select is(
  (select count(*)::int from storage.objects where bucket_id = 'avatars'),
  1, 'reader lists only their own files');

update storage.objects set name = '00000000-0000-4000-8000-000000000001/stolen.webp'
  where name = '00000000-0000-4000-8000-000000000002/ana.webp';
delete from storage.objects where name = '00000000-0000-4000-8000-000000000002/ana.webp';

select lives_ok(
  $$ update storage.objects set name = '00000000-0000-4000-8000-000000000001/me2.webp'
     where name = '00000000-0000-4000-8000-000000000001/me.webp' $$,
  'reader renames their own file');
select throws_ok(
  $$ update storage.objects set name = '00000000-0000-4000-8000-000000000002/me2.webp'
     where name = '00000000-0000-4000-8000-000000000001/me2.webp' $$,
  '42501', null, 'reader cannot move a file into another reader''s folder');
select lives_ok(
  $$ delete from storage.objects where name = '00000000-0000-4000-8000-000000000001/me2.webp' $$,
  'reader deletes their own file');

-- ---------------------------------------------------------------------------
-- checks as the superuser: Ana's file was neither changed nor deleted
-- ---------------------------------------------------------------------------
reset role;
select is(
  (select count(*)::int from storage.objects where name = '00000000-0000-4000-8000-000000000002/ana.webp'),
  1, 'another reader''s file cannot be renamed or deleted');
select is(
  (select count(*)::int from storage.objects where bucket_id = 'avatars'),
  1, 'only the other reader''s file is left');

select * from finish();
rollback;
