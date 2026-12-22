-- Local development seed: the same mock readers, books, shelves and reviews as the phase 1 prototypes
-- (same ids). Generated from design/shared/mock-data.js; never used in production.
--
-- Every mock reader can sign in locally with <username without dots/underscores>@example.test and the
-- password 'buildbookz-dev' (e.g. boban@example.test). These are local test credentials only.

-- readers: auth users first; the on_auth_user_created trigger creates their profiles
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change)
values
  ('00000000-0000-0000-0000-000000000000', '00000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'boban@example.test',
   extensions.crypt('buildbookz-dev', extensions.gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"]}', '{"username":"boban","display_name":"Boban"}',
   '2026-01-10T10:00:00Z', '2026-01-10T10:00:00Z', '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', '00000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'anacita@example.test',
   extensions.crypt('buildbookz-dev', extensions.gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"]}', '{"username":"ana.cita","display_name":"Ana Petrović"}',
   '2026-02-11T10:00:00Z', '2026-02-11T10:00:00Z', '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', '00000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'markosf@example.test',
   extensions.crypt('buildbookz-dev', extensions.gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"]}', '{"username":"marko_sf","display_name":"Marko Ilić"}',
   '2026-03-12T10:00:00Z', '2026-03-12T10:00:00Z', '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', '00000000-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'jelena@example.test',
   extensions.crypt('buildbookz-dev', extensions.gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"]}', '{"username":"jelena","display_name":"Jelena Marković"}',
   '2026-04-13T10:00:00Z', '2026-04-13T10:00:00Z', '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', '00000000-0000-4000-8000-000000000005', 'authenticated', 'authenticated', 'nikolar@example.test',
   extensions.crypt('buildbookz-dev', extensions.gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"]}', '{"username":"nikola.r","display_name":"Nikola Radić"}',
   '2026-05-14T10:00:00Z', '2026-05-14T10:00:00Z', '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', '00000000-0000-4000-8000-000000000006', 'authenticated', 'authenticated', 'milica@example.test',
   extensions.crypt('buildbookz-dev', extensions.gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"]}', '{"username":"milica","display_name":"Milica Jovanović"}',
   '2026-06-15T10:00:00Z', '2026-06-15T10:00:00Z', '', '', '', '');

insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
values
  (gen_random_uuid(), '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', 'email', '{"sub":"00000000-0000-4000-8000-000000000001","email":"boban@example.test","email_verified":true}', now(), '2026-01-10T10:00:00Z', '2026-01-10T10:00:00Z'),
  (gen_random_uuid(), '00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000002', 'email', '{"sub":"00000000-0000-4000-8000-000000000002","email":"anacita@example.test","email_verified":true}', now(), '2026-02-11T10:00:00Z', '2026-02-11T10:00:00Z'),
  (gen_random_uuid(), '00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000003', 'email', '{"sub":"00000000-0000-4000-8000-000000000003","email":"markosf@example.test","email_verified":true}', now(), '2026-03-12T10:00:00Z', '2026-03-12T10:00:00Z'),
  (gen_random_uuid(), '00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000004', 'email', '{"sub":"00000000-0000-4000-8000-000000000004","email":"jelena@example.test","email_verified":true}', now(), '2026-04-13T10:00:00Z', '2026-04-13T10:00:00Z'),
  (gen_random_uuid(), '00000000-0000-4000-8000-000000000005', '00000000-0000-4000-8000-000000000005', 'email', '{"sub":"00000000-0000-4000-8000-000000000005","email":"nikolar@example.test","email_verified":true}', now(), '2026-05-14T10:00:00Z', '2026-05-14T10:00:00Z'),
  (gen_random_uuid(), '00000000-0000-4000-8000-000000000006', '00000000-0000-4000-8000-000000000006', 'email', '{"sub":"00000000-0000-4000-8000-000000000006","email":"milica@example.test","email_verified":true}', now(), '2026-06-15T10:00:00Z', '2026-06-15T10:00:00Z');

-- profile details the trigger does not know about (created_at is protected by a trigger, so pause it)
alter table public.profiles disable trigger profiles_touch;
update public.profiles set city = 'Beograd', bio = 'Naučna fantastika, domaći klasici i dobra kafa. Rado menjam knjige uživo.', created_at = '2026-01-10T10:00:00Z' where id = '00000000-0000-4000-8000-000000000001';
update public.profiles set city = 'Novi Sad', bio = 'Čitam sve što ima mapu na prvoj strani.', created_at = '2026-02-11T10:00:00Z' where id = '00000000-0000-4000-8000-000000000002';
update public.profiles set city = 'Beograd', bio = 'Hard SF i sajberpank. Kolekcionar prvih izdanja.', created_at = '2026-03-12T10:00:00Z' where id = '00000000-0000-4000-8000-000000000003';
update public.profiles set city = 'Niš', bio = 'Ruski klasici, poezija i duge šetnje.', created_at = '2026-04-13T10:00:00Z' where id = '00000000-0000-4000-8000-000000000004';
update public.profiles set city = 'Kragujevac', bio = 'Pavić, Andrić, Kiš. Uvek tražim retka izdanja.', created_at = '2026-05-14T10:00:00Z' where id = '00000000-0000-4000-8000-000000000005';
update public.profiles set city = 'Novi Sad', bio = 'Bajke za odrasle i fantastika.', created_at = '2026-06-15T10:00:00Z' where id = '00000000-0000-4000-8000-000000000006';
alter table public.profiles enable trigger profiles_touch;

-- catalogue
insert into public.books (id, slug, isbn13, title, authors, publisher, published_year, pages, genres, external_source)
values
  ('10000000-0000-4000-8000-000000000001', 'dune', '9788610000000', 'Dina', array['Frank Herbert']::text[], 'Laguna', 1965, 712, array['science_fiction', 'classics']::text[], 'openlibrary'),
  ('10000000-0000-4000-8000-000000000002', 'foundation', '9788610007919', 'Zadužbina', array['Isaac Asimov']::text[], 'Laguna', 1951, 296, array['science_fiction']::text[], 'openlibrary'),
  ('10000000-0000-4000-8000-000000000003', '1984', '9788610015838', '1984', array['George Orwell']::text[], 'Vulkan', 1949, 352, array['science_fiction', 'classics']::text[], 'openlibrary'),
  ('10000000-0000-4000-8000-000000000004', 'martian', '9788610023757', 'Marsovac', array['Andy Weir']::text[], 'Laguna', 2011, 384, array['science_fiction']::text[], 'openlibrary'),
  ('10000000-0000-4000-8000-000000000005', 'hailmary', '9788610031676', 'Projekat Zdravo Marijo', array['Andy Weir']::text[], 'Laguna', 2021, 496, array['science_fiction']::text[], 'openlibrary'),
  ('10000000-0000-4000-8000-000000000006', 'drina', '9788610039595', 'Na Drini ćuprija', array['Ivo Andrić']::text[], 'Prosveta', 1945, 408, array['fiction', 'classics']::text[], 'openlibrary'),
  ('10000000-0000-4000-8000-000000000007', 'dervis', '9788610047514', 'Derviš i smrt', array['Meša Selimović']::text[], 'Svjetlost', 1966, 456, array['fiction', 'classics']::text[], 'openlibrary'),
  ('10000000-0000-4000-8000-000000000008', 'margarita', '9788610055433', 'Majstor i Margarita', array['Mihail Bulgakov']::text[], 'Paideia', 1967, 480, array['fiction', 'classics']::text[], 'openlibrary'),
  ('10000000-0000-4000-8000-000000000009', 'hazari', '9788610063352', 'Hazarski rečnik', array['Milorad Pavić']::text[], 'Dereta', 1984, 336, array['fiction']::text[], 'openlibrary'),
  ('10000000-0000-4000-8000-000000000010', 'solitude', '9788610071271', 'Sto godina samoće', array['Gabriel García Márquez']::text[], 'Laguna', 1967, 432, array['fiction', 'classics']::text[], 'openlibrary'),
  ('10000000-0000-4000-8000-000000000011', 'hobbit', '9788610079190', 'Hobit', array['J. R. R. Tolkien']::text[], 'Čarobna knjiga', 1937, 320, array['fantasy', 'children', 'classics']::text[], 'openlibrary'),
  ('10000000-0000-4000-8000-000000000012', 'neuromancer', '9788610087109', 'Neuromanser', array['William Gibson']::text[], 'Laguna', 1984, 304, array['science_fiction']::text[], 'openlibrary'),
  ('10000000-0000-4000-8000-000000000013', 'solaris', '9788610095028', 'Solaris', array['Stanisław Lem']::text[], 'Polaris', 1961, 264, array['science_fiction']::text[], 'openlibrary'),
  ('10000000-0000-4000-8000-000000000014', 'prince', '9788610102947', 'Mali princ', array['Antoine de Saint-Exupéry']::text[], 'Vulkan', 1943, 112, array['children', 'classics']::text[], 'openlibrary'),
  ('10000000-0000-4000-8000-000000000015', 'crime', '9788610110866', 'Zločin i kazna', array['Fjodor Dostojevski']::text[], 'Laguna', 1866, 560, array['fiction', 'classics']::text[], 'openlibrary'),
  ('10000000-0000-4000-8000-000000000016', 'lefthand', '9788610118785', 'Leva ruka tame', array['Ursula K. Le Guin']::text[], 'Kontrast', 1969, 320, array['science_fiction']::text[], 'openlibrary');

-- the years above are those of the stories; these editions are newer, and all of them Serbian
update public.books
set language = 'sr', first_year = published_year,
    published_year = 2005 + (right(id::text, 2)::int * 7) % 19;
update public.books set work_title = 'Dune' where slug = 'dune';

-- a second edition of Dune (feedback group 5): the English one, on Milica's shelf
insert into public.books (id, slug, isbn13, title, authors, publisher, published_year, pages, genres,
  external_source, story_id, work_id, language, first_year, work_title, series, cover_c1, cover_c2)
values
  ('10000000-0000-4000-8000-000000000017', 'dune-1978', '9780425038918', 'Dune', array['Frank Herbert']::text[], 'Berkley', 1978, 533, array['science_fiction', 'classics']::text[], 'openlibrary',
   '10000000-0000-4000-8000-000000000001', 'OL893414W', 'en', 1965, 'Dune', 'Dune (1)', '#b8522a', '#f0c36a');

-- cover colours (Leva ruka tame has none: the app picks a pair itself)
update public.books b
set cover_c1 = c.c1, cover_c2 = c.c2
from (values
  ('dune', '#3b2a1a', '#c8873e'),
  ('foundation', '#d9c7a8', '#4b5a26'),
  ('1984', '#a59b8e', '#3a332c'),
  ('martian', '#d8490e', '#f2c08a'),
  ('hailmary', '#121010', '#e2512a'),
  ('drina', '#aeb4ae', '#3a3f3a'),
  ('dervis', '#94918b', '#2a2a28'),
  ('margarita', '#886f49', '#c0392b'),
  ('hazari', '#b68752', '#5a2a1a'),
  ('solitude', '#1e1e1a', '#b39a62'),
  ('hobbit', '#4c3f33', '#c2533a'),
  ('neuromancer', '#2e85b2', '#b9e0f0'),
  ('solaris', '#f3f0ea', '#ac2a25'),
  ('prince', '#d9ceb4', '#4a6fa8'),
  ('crime', '#693331', '#d8c5a8')
) as c(slug, c1, c2)
where b.slug = c.slug;

-- shelves; Marsovac (Boban) and Hail Mary (Marko) are offers from before conditions existed,
-- which the trigger would refuse today
alter table public.user_books disable trigger user_books_condition;
insert into public.user_books (user_id, book_id, status, read, available_for_trade, condition, created_at)
values
  ('00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'owned', true, false, null, '2026-11-02T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', 'owned', true, true, 'used', '2026-11-05T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000003', 'owned', true, false, null, '2026-11-08T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000004', 'owned', true, true, null, '2026-11-11T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000005', 'owned', true, false, null, '2026-11-14T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000006', 'owned', true, false, null, '2026-11-17T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000007', 'owned', false, false, null, '2026-11-20T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000012', 'owned', true, false, null, '2026-11-23T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000013', 'wishlist', false, false, null, '2026-11-26T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000016', 'wishlist', false, false, null, '2026-11-01T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000009', 'wishlist', false, false, null, '2026-11-04T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000011', 'owned', true, false, null, '2026-11-07T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', 'owned', true, true, 'used', '2026-11-10T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000014', 'owned', true, false, null, '2026-11-13T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000010', 'owned', true, false, null, '2026-11-16T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000016', 'owned', true, true, 'like_new', '2026-11-19T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000006', 'wishlist', false, false, null, '2026-11-22T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000012', 'owned', true, false, null, '2026-11-25T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000002', 'owned', true, false, null, '2026-11-28T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000013', 'owned', true, true, 'like_new', '2026-11-03T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000001', 'owned', true, false, null, '2026-11-06T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000004', 'owned', true, false, null, '2026-11-09T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000005', 'owned', true, true, null, '2026-11-12T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000003', 'wishlist', false, false, null, '2026-11-15T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000008', 'owned', true, false, null, '2026-11-18T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000015', 'owned', true, true, 'damaged', '2026-11-21T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000003', 'owned', true, false, null, '2026-11-24T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000007', 'owned', true, false, null, '2026-11-27T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000014', 'wishlist', false, false, null, '2026-11-02T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000009', 'owned', true, true, 'used', '2026-11-05T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000006', 'owned', true, false, null, '2026-11-08T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000007', 'owned', true, false, null, '2026-11-11T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000015', 'owned', true, false, null, '2026-11-14T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000010', 'owned', true, false, null, '2026-11-17T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000001', 'wishlist', false, false, null, '2026-11-20T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000006', '10000000-0000-4000-8000-000000000017', 'owned', true, false, null, '2026-11-20T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000006', '10000000-0000-4000-8000-000000000014', 'owned', true, false, null, '2026-11-23T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000006', '10000000-0000-4000-8000-000000000011', 'owned', true, true, 'used', '2026-11-26T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000006', '10000000-0000-4000-8000-000000000008', 'owned', true, false, null, '2026-11-01T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000006', '10000000-0000-4000-8000-000000000010', 'owned', false, false, null, '2026-11-04T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000006', '10000000-0000-4000-8000-000000000004', 'wishlist', false, false, null, '2026-11-07T12:00:00Z');
alter table public.user_books enable trigger user_books_condition;

-- reviews; the trigger would stamp every one with the time of the seed, so they get their own
-- dates (friends_feed() shows a written review by its last change)
alter table public.reviews disable trigger reviews_touch;
insert into public.reviews (user_id, book_id, rating, body, created_at)
values
  ('00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 5, 'Svet koji se oseća stvarnije od našeg. Čitam je svake druge godine.', '2026-11-02T18:00:00Z'),
  ('00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', 4, 'Ideje veće od likova, ali kakve ideje.', '2026-11-05T18:00:00Z'),
  ('00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000003', 4, null, '2026-11-08T18:00:00Z'),
  ('00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000004', 5, 'Najzabavnija knjiga o krompiru ikad napisana.', '2026-11-11T18:00:00Z'),
  ('00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000005', 5, null, '2026-11-14T18:00:00Z'),
  ('00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000006', 5, 'Most kao glavni junak. Neponovljivo.', '2026-11-17T18:00:00Z'),
  ('00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000012', 3, null, '2026-11-23T18:00:00Z'),
  ('00000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000011', 5, 'Prva knjiga koju sam kupila svojim novcem.', '2026-11-07T18:00:00Z'),
  ('00000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', 4, null, '2026-11-10T18:00:00Z'),
  ('00000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000014', 5, null, '2026-11-13T18:00:00Z'),
  ('00000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000010', 5, 'Makondo mi i dalje odzvanja.', '2026-11-16T18:00:00Z'),
  ('00000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000016', 4, null, '2026-11-19T18:00:00Z'),
  ('00000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000012', 5, 'Definisao je žanr. Obavezno.', '2026-11-25T18:00:00Z'),
  ('00000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000002', 5, null, '2026-11-28T18:00:00Z'),
  ('00000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000013', 5, 'Okean koji misli. Lem je genije.', '2026-11-03T18:00:00Z'),
  ('00000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000001', 5, null, '2026-11-06T18:00:00Z'),
  ('00000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000004', 4, null, '2026-11-09T18:00:00Z'),
  ('00000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000005', 5, null, '2026-11-12T18:00:00Z'),
  ('00000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000008', 5, 'Mačak Behemot zaslužuje sopstvenu knjigu.', '2026-11-18T18:00:00Z'),
  ('00000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000015', 5, null, '2026-11-21T18:00:00Z'),
  ('00000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000003', 4, null, '2026-11-24T18:00:00Z'),
  ('00000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000007', 5, 'Najlepša rečenica na našem jeziku je u ovoj knjizi.', '2026-11-27T18:00:00Z'),
  ('00000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000009', 5, 'Čitao sam i mušku i žensku verziju.', '2026-11-05T18:00:00Z'),
  ('00000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000006', 5, null, '2026-11-08T18:00:00Z'),
  ('00000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000007', 5, null, '2026-11-11T18:00:00Z'),
  ('00000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000015', 4, null, '2026-11-14T18:00:00Z'),
  ('00000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000010', 4, null, '2026-11-17T18:00:00Z'),
  ('00000000-0000-4000-8000-000000000006', '10000000-0000-4000-8000-000000000014', 5, null, '2026-11-23T18:00:00Z'),
  ('00000000-0000-4000-8000-000000000006', '10000000-0000-4000-8000-000000000011', 5, null, '2026-11-26T18:00:00Z'),
  ('00000000-0000-4000-8000-000000000006', '10000000-0000-4000-8000-000000000008', 4, null, '2026-11-01T18:00:00Z');
update public.reviews set updated_at = created_at;
alter table public.reviews enable trigger reviews_touch;

-- friendships (phase 10a): boban is friends with marko_sf and ana.cita; nikola.r asked boban
insert into public.friendships (requester_id, addressee_id, status, created_at, accepted_at)
values
  ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000003', 'accepted', '2026-11-20T09:00:00Z', '2026-11-20T10:00:00Z'),
  ('00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000001', 'accepted', '2026-11-21T09:00:00Z', '2026-11-21T10:00:00Z'),
  ('00000000-0000-4000-8000-000000000005', '00000000-0000-4000-8000-000000000001', 'pending', '2026-12-01T09:00:00Z', null);

-- trade contacts: only the reader and their accepted trade partners can read them
insert into public.trade_contacts (user_id, contact)
values
  ('00000000-0000-4000-8000-000000000001', 'Instagram @boban.knjige'),
  ('00000000-0000-4000-8000-000000000004', 'Telegram @jelena_cita'),
  ('00000000-0000-4000-8000-000000000005', 'nikola.knjige@example.test');

-- trade requests: jelena asks boban for Foundation (pending), boban and nikola.r agreed on
-- the Dictionary of the Khazars for The Martian (accepted)
insert into public.trade_requests (id, requester_id, owner_id, book_id, offered_book_id, note, status, created_at)
values
  ('20000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000001',
   '10000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000015', 'Mogu da ti je donesem u Beograd sledećeg meseca.', 'pending', '2026-12-05T12:00:00Z'),
  ('20000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000005',
   '10000000-0000-4000-8000-000000000009', '10000000-0000-4000-8000-000000000004', null, 'pending', '2026-12-02T12:00:00Z');
-- accepted through an update, so responded_at is set by the trigger
update public.trade_requests set status = 'accepted' where id = '20000000-0000-4000-8000-000000000002';

-- trades 2: jelena gives her 1984 to marko_sf, who has it on his wishlist (pending)
insert into public.trade_requests (id, requester_id, owner_id, book_id, note, initiator, gift, status, created_at)
values
  ('20000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000004',
   '10000000-0000-4000-8000-000000000003', 'Pročitala sam je dvaput, tvoja je ako želiš.', 'owner', true, 'pending', '2026-12-08T12:00:00Z');

-- messages (phase 10b): boban and marko_sf are friends (boban has not read marko's last
-- message), boban and nikola.r arranged their trade, jelena wrote about her pending trade
-- request (one message deleted, unread by boban)
insert into public.messages (id, sender_id, recipient_id, body, created_at, deleted_at)
values
  ('30000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000003',
   'Da li si pročitao Neuromansera?', '2026-12-10T18:00:00Z', null),
  ('30000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000001',
   'Jesam, sjajan je. Mogu da ti ga pozajmim.', '2026-12-10T18:20:00Z', null),
  ('30000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000003',
   'Može, vidimo se u subotu.', '2026-12-10T18:30:00Z', null),
  ('30000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000001',
   'Ponesi i Solaris ako stigneš.', '2026-12-13T09:00:00Z', null),
  ('30000000-0000-4000-8000-000000000005', '00000000-0000-4000-8000-000000000005', '00000000-0000-4000-8000-000000000001',
   'Hazarski rečnik je tvoj, kad ti odgovara?', '2026-12-03T10:00:00Z', null),
  ('30000000-0000-4000-8000-000000000006', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000005',
   'Subota pre podne, kod Narodnog pozorišta?', '2026-12-03T11:00:00Z', null),
  ('30000000-0000-4000-8000-000000000007', '00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000001',
   'Zdravo! Da li je Zadužbina još slobodna?', '2026-12-05T12:10:00Z', null),
  ('30000000-0000-4000-8000-000000000008', '00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000001',
   null, '2026-12-05T12:12:00Z', '2026-12-05T12:13:00Z');

-- how far each reader has read (the seed may set read_at; clients always get the server time)
insert into public.conversation_reads (user_id, other_id, read_at)
values
  ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000003', '2026-12-10T18:25:00Z'),
  ('00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000001', '2026-12-10T19:00:00Z'),
  ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000005', '2026-12-03T10:30:00Z'),
  ('00000000-0000-4000-8000-000000000005', '00000000-0000-4000-8000-000000000001', '2026-12-03T12:00:00Z');

-- blocks: ana.cita blocked nikola.r (no friendship or trade between them to end)
insert into public.blocks (blocker_id, blocked_id, created_at)
values
  ('00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000005', '2026-12-12T20:00:00Z');
