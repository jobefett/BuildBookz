-- Reports: who may send one, what the owner's decision removes, which emails wait.
-- From the seed: marko_sf is a friend of boban; both have books and reviews.
begin;
select plan(52);

create function pg_temp.reader(name text) returns uuid language sql as
  $$ select id from public.profiles where username = name $$;
create function pg_temp.book(name text) returns uuid language sql as
  $$ select id from public.books where slug = name $$;
-- a report the way the Edge Function stores it
create function pg_temp.report(
  who text, kind text, author text default null, book text default null,
  message uuid default null, reason text default 'insult', note text default null
) returns void language sql as $$
  select public.add_report(pg_temp.reader(who), kind, reason, note, 'http://function.test/reports',
    pg_temp.reader(author), pg_temp.book(book), message)
$$;
create function pg_temp.newest() returns public.reports language sql as
  $$ select r from public.reports r order by r.id desc limit 1 $$;
create function pg_temp.decide(what public.report_decision, why text default null) returns void
language sql as $$
  update public.reports set decision = what, explanation = why where id = (pg_temp.newest()).id
$$;
create function pg_temp.used(name text, hour int, day int) returns void language sql as $$
  insert into public.lookup_usage (reader_id, kind, seconds, started_at, used)
  select pg_temp.reader(name), 'report', r.seconds,
    to_timestamp(floor(extract(epoch from now()) / r.seconds) * r.seconds), r.used
  from (values (3600, hour), (86400, day)) as r(seconds, used)
  on conflict on constraint lookup_usage_pkey do update set used = excluded.used
$$;

-- a written review by marko_sf, a message of his to boban, and a profile with everything on it
insert into public.reviews (user_id, book_id, rating, body)
values (pg_temp.reader('marko_sf'), pg_temp.book('hobbit'), 2, 'Bad words')
on conflict (user_id, story_id) do update set body = 'Bad words', rating = 2;
insert into public.messages (id, sender_id, recipient_id, body) values
  ('39999999-0000-4000-8000-000000000001', pg_temp.reader('marko_sf'), pg_temp.reader('boban'), 'Send money first');
update public.profiles set bio = 'Cheap phones', city = 'Novi Sad', display_name = 'Marko',
  avatar_url = 'http://127.0.0.1:54321/storage/v1/object/public/avatars/' || id || '/me.webp'
  where username = 'marko_sf';

-- ---------------------------------------------------------------------------
-- nobody but the function and the owner reaches the reports
-- ---------------------------------------------------------------------------
select table_privs_are('public', 'reports', 'anon', '{}', 'guests have no access to reports');
select table_privs_are('public', 'reports', 'authenticated', '{}', 'nor have readers');
select table_privs_are('public', 'reports', 'service_role', '{}', 'nor the function, but through its three functions');
select ok((select relrowsecurity from pg_class where oid = 'public.reports'::regclass), 'RLS is on');
select is((select count(*)::int from pg_policy where polrelid = 'public.reports'::regclass), 0, 'without any policy');
select is(
  (select array_agg(distinct r.name || ':' || p.proname) from pg_proc p, (values ('anon'), ('authenticated')) r(name)
   where p.proname in ('add_report', 'take_report_mails', 'report_mails_sent', 'decide_report',
     'follow_decision', 'send_report_mails', 'delete_old_reports')
     and has_function_privilege(r.name, p.oid, 'execute')),
  null, 'readers cannot call any of the functions');
select is(
  (select count(*)::int from pg_proc p where p.proname in ('add_report', 'take_report_mails', 'report_mails_sent')
     and has_function_privilege('service_role', p.oid, 'execute')), 3, 'the Edge Function can call its three');

-- ---------------------------------------------------------------------------
-- what can be reported
-- ---------------------------------------------------------------------------
select lives_ok($$ select pg_temp.report('boban', 'review', 'marko_sf', 'hobbit') $$, 'a review');
select results_eq(
  $$ select r.kind, r.content, r.author, r.reporter, r.page, r.mail, r.decision from pg_temp.newest() r $$,
  $$ values ('review', 'Bad words', 'marko_sf', 'boban', '/books/hobbit', 'new', null::public.report_decision) $$,
  'is kept as it was, with both readers and its page, and the owner will be told');
select is((select body from public.reviews where user_id = pg_temp.reader('marko_sf') and book_id = pg_temp.book('hobbit')),
  'Bad words', 'the site still shows it');
select pg_temp.report('boban', 'review', 'marko_sf', 'hobbit', reason => 'spam');
select is((select count(*)::int from public.reports), 1, 'the same reader reports the same thing once');
insert into public.reviews (user_id, book_id, rating, body)
values (pg_temp.reader('marko_sf'), pg_temp.book('dune-1978'), 1, 'Bad words')
on conflict (user_id, story_id) do update set body = 'Bad words', book_id = excluded.book_id;
select pg_temp.report('ana.cita', 'review', 'marko_sf', 'dune');
select is((pg_temp.newest()).book_id, pg_temp.book('dune-1978'),
  'a review is found from the page of another edition too');
delete from public.reports where id = (pg_temp.newest()).id;
select throws_ok($$ select pg_temp.report('marko_sf', 'review', 'marko_sf', 'hobbit') $$, 'PT404', 'not_there',
  'not their own review');
select throws_ok($$ select pg_temp.report('ana.cita', 'message', message => '39999999-0000-4000-8000-000000000001') $$,
  'PT404', 'not_there', 'not a message between others');
select throws_ok($$ select pg_temp.report('marko_sf', 'message', message => '39999999-0000-4000-8000-000000000001') $$,
  'PT404', 'not_there', 'not a message they sent');
select throws_ok($$ select pg_temp.report('boban', 'profile') $$, 'PT404', 'not_there', 'not a profile that does not exist');
select throws_ok($$ select pg_temp.report('boban', 'profile', 'marko_sf', reason => 'none') $$, '23514', null,
  'only a known reason');
select throws_ok($$ select pg_temp.report('boban', 'profile', 'marko_sf', reason => 'other') $$, '23514', null,
  '"something else" has to be explained');

-- ---------------------------------------------------------------------------
-- the emails that wait
-- ---------------------------------------------------------------------------
select pg_temp.report('ana.cita', 'review', 'marko_sf', 'hobbit');
create temp table first_mails as select * from public.take_report_mails();
select results_eq('select mail, kind, author_email from first_mails order by id',
  $$ values ('new', 'review', null::text), ('new', 'review', null) $$,
  'both reports go into one email to the owner, without who wrote it');
select is((select count(*)::int from public.take_report_mails()), 0, 'what is taken is not taken twice');
select public.report_mails_sent((select array_agg(id) from first_mails), 'new');
select is((select count(*)::int from public.reports where mail is null), 2, 'sent emails wait no more');
select pg_temp.report('boban', 'profile', 'marko_sf', reason => 'spam');
select is((select count(*)::int from public.take_report_mails()), 0, 'the owner gets at most one email an hour');

-- ---------------------------------------------------------------------------
-- a review
-- ---------------------------------------------------------------------------
select throws_ok(
  $$ update public.reports set decision = 'remove_picture' where kind = 'review' $$,
  'P0001', '"remove_picture" is not a decision for a report of kind "review".', 'a decision has to fit');
update public.reports set decision = 'remove', explanation = 'Insults'
  where kind = 'review' and reporter = 'boban';
select results_eq(
  $$ select rating::int, body from public.reviews
     where user_id = pg_temp.reader('marko_sf') and book_id = pg_temp.book('hobbit') $$,
  $$ values (2, null::text) $$, 'the text goes, the rating stays');
select results_eq(
  $$ select reporter, decision::text, tell_author, mail from public.reports where kind = 'review' order by reporter $$,
  $$ values ('ana.cita', 'remove', false, 'decided'), ('boban', 'remove', true, 'decided') $$,
  'the other report of it is decided too, and the author is told once');
select results_eq(
  $$ select reporter_email is not null, author_email is not null, explanation, book_slug
     from public.take_report_mails() order by id $$,
  $$ values (true, true, 'Insults', 'hobbit'), (true, false, null, 'hobbit') $$,
  'both who reported it get an email, the author one');
select throws_ok($$ update public.reports set decision = 'keep' where kind = 'review' $$, 'P0001', null,
  'a decision is final');
select is((select count(*)::int from net.http_request_queue where url = 'http://function.test/reports'), 1,
  'and the function was asked to send them');

-- ---------------------------------------------------------------------------
-- a message
-- ---------------------------------------------------------------------------
select pg_temp.report('boban', 'message', message => '39999999-0000-4000-8000-000000000001', reason => 'spam');
select results_eq($$ select r.author, r.page, r.removed_before from pg_temp.newest() r $$,
  $$ values ('marko_sf', null::text, 1) $$, 'the owner sees that something of the same reader was removed before');
select pg_temp.decide('keep');
select is((select body from public.messages where id = '39999999-0000-4000-8000-000000000001'), 'Send money first',
  '"keep" changes nothing');
select is((pg_temp.newest()).tell_author, false, 'and the author does not hear of it');
select lives_ok(
  $$ select pg_temp.report('boban', 'message', message => '39999999-0000-4000-8000-000000000001', reason => 'spam') $$,
  'a decided one can be reported again');
select pg_temp.decide('remove');
select results_eq(
  $$ select body, deleted_at is not null from public.messages where id = '39999999-0000-4000-8000-000000000001' $$,
  $$ values (null::text, true) $$, 'a removed message leaves its mark, like one the sender deleted');

-- ---------------------------------------------------------------------------
-- a profile, part by part
-- ---------------------------------------------------------------------------
create function pg_temp.marko() returns table (name text, username text, city text, bio text, picture boolean)
language sql as $$
  select p.display_name, p.username, p.city, p.bio, p.avatar_url is not null from public.profiles p
  where p.id = (select id from auth.users where email like 'markosf@%')
$$;
update public.reports set decision = 'remove_about' where kind = 'profile';
select results_eq('select * from pg_temp.marko()',
  $$ values ('Marko', 'marko_sf', null::text, null::text, true) $$, '"about" takes the text and the city');
select pg_temp.report('boban', 'profile', 'marko_sf', reason => 'picture');
select pg_temp.decide('remove_picture');
select results_eq('select * from pg_temp.marko()',
  $$ values ('Marko', 'marko_sf', null::text, null::text, false) $$, '"picture" takes the picture');
select is((pg_temp.newest()).picture, pg_temp.reader('marko_sf') || '/me.webp', 'and says which file has to go');
select pg_temp.report('boban', 'profile', 'marko_sf', reason => 'fake');
create temp table marko as select pg_temp.reader('marko_sf') as id;
select pg_temp.decide('remove_name');
select results_eq('select * from pg_temp.marko()',
  $$ values ('', null::text, null::text, null::text, false) $$, '"name" takes both names: the reader chooses again');
update public.profiles set username = 'marko_sf' where id = (select id from marko);

-- ---------------------------------------------------------------------------
-- an edition
-- ---------------------------------------------------------------------------
update public.books set cover_url = 'https://covers.test/bad.jpg', cover_c1 = '#111111', cover_c2 = '#222222'
  where slug = 'dune';
insert into public.books (slug, title, work_title, authors, external_source, story_id, added_by, other_cover_url)
select 'dune-by-hand', 'Typed by a reader', 'Dune', authors, 'manual', story_id, pg_temp.reader('marko_sf'),
  'https://covers.test/bad.jpg'
from public.books where slug = 'dune';
select pg_temp.report('boban', 'edition', book => 'dune', reason => 'cover');
select is((pg_temp.newest()).author, 'Open Library', 'an edition says where it came from');
select pg_temp.decide('remove');
select results_eq(
  $$ select slug, cover_url, other_cover_url, drawn is not null from public.books where slug in ('dune', 'dune-by-hand') order by slug $$,
  $$ values ('dune', null::text, null::text, true), ('dune-by-hand', null, null, true) $$,
  'its picture goes, also where another edition borrowed it, and the cover is drawn');
select is((pg_temp.newest()).tell_author, false, 'nobody described it, so nobody is told');

select pg_temp.report('boban', 'edition', book => 'dune-by-hand', reason => 'wrong', note => 'The year is wrong');
select results_eq($$ select r.author, r.note from pg_temp.newest() r $$, $$ values ('marko_sf', 'The year is wrong') $$,
  'or which reader described it');
select pg_temp.decide('fixed');
select results_eq(
  $$ select decision::text, book_title, author_email is not null from public.take_report_mails()
     where book_slug = 'dune-by-hand' $$,
  $$ values ('fixed', 'Dune', true) $$,
  'who hears that it was corrected; the email names the book as the source does');

-- ---------------------------------------------------------------------------
-- limits, jobs, accounts
-- ---------------------------------------------------------------------------
select pg_temp.used('boban', 20, 20);
select throws_ok($$ select pg_temp.report('boban', 'profile', 'ana.cita') $$, 'PT429', 'too_many', 'at most 20 an hour');
select pg_temp.used('boban', 1, 40);
select throws_ok($$ select pg_temp.report('boban', 'profile', 'ana.cita') $$, 'PT429', 'too_many', 'and 40 a day');
select pg_temp.used('boban', 1, 1);

select is(private.delete_old_reports(), 0, 'decided reports stay for 6 months');
create temp table counted as select count(*)::int as n from public.reports;
update public.reports set decided_at = now() - interval '7 months' where kind = 'edition';
select is(private.delete_old_reports(), 2, 'and are deleted after that');
select is((select array_agg(jobname order by jobname) from cron.job where jobname like '%report%'),
  '{delete-old-reports,send-report-mails}'::text[], 'by jobs that run by themselves');

select pg_temp.report('ana.cita', 'profile', 'boban');
select isnt((select count(*)::int from public.reports where reporter = 'boban'), 0, 'reports by Boban');
delete from auth.users where id = (select id from marko);
select is((select count(*)::int from public.reports where author = 'marko_sf'), 0,
  'an account takes along the reports of what it wrote');
delete from auth.users where id = pg_temp.reader('ana.cita');
select is((select count(*)::int from public.reports where reporter = 'ana.cita'), 0, 'and the ones it sent');

-- ---------------------------------------------------------------------------
-- the shelf without its unused columns
-- ---------------------------------------------------------------------------
select hasnt_column('public', 'user_books', 'read', 'a shelf has no column "read"');
select hasnt_column('public', 'user_books', 'notes', 'nor "notes"');

select * from finish();
rollback;
