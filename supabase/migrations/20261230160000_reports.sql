-- A reader reports a review, a profile, a message or an edition; the owner of the site decides.
--
--  * The Edge Function `reports` takes a report (add_report) and sends the emails. Nobody else
--    reaches the table: neither guests nor readers have a grant, and RLS has no policy.
--  * The owner works in the dashboard: Table Editor, `reports`, rows without a decision. Picking
--    a value in `decision` is all: the content goes in the same transaction, other open reports
--    of the same content are decided with it, and the emails follow.
--  * Until then nothing changes on the site.
--  * A decided report is deleted after 6 months. Accounts take their reports along.

create extension if not exists pg_net with schema extensions;

-- an enum, because the dashboard offers its values as a list
create type public.report_decision as enum
  ('keep', 'remove', 'remove_picture', 'remove_about', 'remove_name', 'fixed');

create table public.reports (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  kind text not null
    constraint reports_kind check (kind in ('review', 'profile', 'message', 'edition')),
  reason text not null
    constraint reports_reason check (reason in
      ('insult', 'threat', 'spam', 'personal', 'picture', 'fake', 'wrong', 'cover', 'other')),
  note text
    constraint reports_note_length check (char_length(note) <= 500)
    constraint reports_note_not_blank check (note ~ '[^[:space:]]'),
  -- as it was when it was reported
  content text not null,
  author text not null,
  removed_before int not null default 0,
  reporter text not null,
  page text,
  -- filled in by the owner
  decision public.report_decision,
  explanation text
    constraint reports_explanation_length check (char_length(explanation) <= 500),
  decided_at timestamptz,

  reporter_id uuid not null references public.profiles (id) on delete cascade,
  author_id uuid references public.profiles (id) on delete cascade,
  book_id uuid references public.books (id) on delete cascade,
  message_id uuid references public.messages (id) on delete cascade,
  -- for the emails
  tell_author boolean not null default false,
  picture text,
  mail text default 'new'
    constraint reports_mail check (mail in ('new', 'decided')),
  mail_at timestamptz not null default now(),
  mail_tries int not null default 0,
  noticed_at timestamptz,
  sender text not null,

  constraint reports_note_for_other check (reason <> 'other' or note is not null),
  constraint reports_target check (case kind
    when 'review' then author_id is not null and book_id is not null and message_id is null
    when 'profile' then author_id is not null and book_id is null and message_id is null
    when 'message' then author_id is not null and book_id is null and message_id is not null
    else book_id is not null and message_id is null end)
);

comment on table public.reports is
  'What readers reported. To decide: pick a value in "decision" (keep, remove; for a profile also remove_picture, remove_about, remove_name; for an edition remove takes its picture away and fixed says that its details were corrected).';
comment on column public.reports.note is 'What the reader who reported it added.';
comment on column public.reports.content is 'The reported text as it was at that moment.';
comment on column public.reports.author is
  'Who wrote it; for an edition who described it, or "Open Library".';
comment on column public.reports.removed_before is
  'How many times something of the same author was removed in the last 6 months.';
comment on column public.reports.page is 'Where it is on the site; a message has no page.';
comment on column public.reports.decision is 'The owner''s choice; it cannot be changed afterwards.';
comment on column public.reports.explanation is
  'Optional, written by the owner before the decision: goes into the email to the author.';
comment on column public.reports.picture is 'The file of a removed profile picture, for the Storage API.';
comment on column public.reports.mail is
  'Which emails wait: "new" to the owner, "decided" to the reader who reported it and to the author.';
comment on column public.reports.sender is 'The address of the Edge Function that sends the emails.';

-- one open report of the same content by the same reader
create unique index reports_once on public.reports
  (reporter_id, kind, author_id, book_id, message_id) nulls not distinct
  where decision is null;
create index reports_author_idx on public.reports (author_id);
create index reports_book_idx on public.reports (book_id);
create index reports_message_idx on public.reports (message_id);
create index reports_mail_idx on public.reports (mail_at) where mail is not null;

alter table public.reports enable row level security;
revoke all on public.reports from anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- a new report
-- ---------------------------------------------------------------------------

-- A reader reports only what they can see and what is not their own (an edition is everybody's).
create function public.add_report(
  reader uuid,
  kind text,
  reason text,
  note text,
  sender text,
  author uuid default null,
  book uuid default null,
  message uuid default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  wait int;
  found_content text;
  found_author uuid := add_report.author;
  found_book uuid := add_report.book;
  found_page text;
begin
  case add_report.kind
    when 'review' then
      -- the page of any edition shows the reviews of all of them
      select r.body, r.book_id, '/books/' || b.slug into found_content, found_book, found_page
      from public.books shown
      join public.reviews r on r.story_id = shown.story_id
      join public.books b on b.id = r.book_id
      where shown.id = add_report.book and r.user_id = add_report.author;
    when 'profile' then
      select concat_ws(E'\n', nullif(p.display_name, ''), '@' || p.username, p.city, p.bio, p.avatar_url),
        '/u/' || p.username
      into found_content, found_page
      from public.profiles p
      where p.id = add_report.author and p.username is not null;
    when 'message' then
      select m.body, m.sender_id into found_content, found_author
      from public.messages m
      where m.id = add_report.message and m.recipient_id = add_report.reader;
    when 'edition' then
      select concat_ws(E'\n', b.title, array_to_string(b.authors, ', '), b.publisher,
          b.published_year::text, b.isbn13, coalesce(b.cover_url, b.other_cover_url)),
        b.added_by, '/books/' || b.slug
      into found_content, found_author, found_page
      from public.books b
      where b.id = add_report.book;
    else
      null;
  end case;
  if found_content is null
    or (add_report.kind <> 'edition' and found_author = add_report.reader)
  then
    raise sqlstate 'PT404' using message = 'not_there';
  end if;

  if exists (
    select 1 from public.reports r
    where r.reporter_id = add_report.reader and r.decision is null and r.kind = add_report.kind
      and r.author_id is not distinct from found_author
      and r.book_id is not distinct from found_book
      and r.message_id is not distinct from add_report.message
  ) then
    return;
  end if;

  wait := public.take_lookup(add_report.reader, 'report',
    '[{"seconds": 3600, "most": 20}, {"seconds": 86400, "most": 40}]');
  if wait > 0 then
    raise sqlstate 'PT429' using message = 'too_many', detail = wait::text;
  end if;

  insert into public.reports (
    kind, reason, note, content, author, removed_before, reporter, page,
    reporter_id, author_id, book_id, message_id, sender
  )
  select
    add_report.kind, add_report.reason, nullif(btrim(add_report.note), ''), found_content,
    coalesce(
      (select coalesce(p.username, p.display_name) from public.profiles p where p.id = found_author),
      'Open Library'),
    (select count(*) from public.reports r where r.author_id = found_author and r.tell_author
       and r.kind <> 'edition'),
    coalesce(p.username, p.display_name), found_page,
    p.id, found_author, found_book, add_report.message, add_report.sender
  from public.profiles p
  where p.id = add_report.reader
  on conflict do nothing;
end;
$$;

comment on function public.add_report(uuid, text, text, text, text, uuid, uuid, uuid) is
  'Stores a report by a reader: PT404 when there is nothing to report, PT429 with the seconds to wait. Service role only.';

-- ---------------------------------------------------------------------------
-- the decision
-- ---------------------------------------------------------------------------

create function private.decide_report()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  old_cover text;
  removed boolean := false;
begin
  if old.decision is not null then
    raise exception 'Report % is already decided. The same content can be reported again on the site.', old.id;
  end if;
  new.decided_at := now();
  new.mail := 'decided';
  new.mail_at := now();
  new.mail_tries := 0;

  -- another report of the same content, decided together with the first one (see below)
  if pg_trigger_depth() > 1 then
    return new;
  end if;

  if not (new.decision = any (case new.kind
    when 'profile' then
      '{keep,remove,remove_picture,remove_about,remove_name}'::public.report_decision[]
    when 'edition' then '{keep,remove,fixed}'::public.report_decision[]
    else '{keep,remove}'::public.report_decision[] end))
  then
    raise exception '"%" is not a decision for a report of kind "%".', new.decision, new.kind;
  end if;

  if new.decision = 'fixed' then
    removed := true;
  elsif new.decision <> 'keep' then
    case new.kind
      when 'review' then
        update public.reviews r set body = null
        where r.user_id = new.author_id and r.body is not null
          and r.story_id = (select b.story_id from public.books b where b.id = new.book_id);
        removed := found;
      when 'message' then
        update public.messages m set deleted_at = now()
        where m.id = new.message_id and m.deleted_at is null;
        removed := found;
      when 'profile' then
        select substring(p.avatar_url from '/avatars/(.+)$') into new.picture
        from public.profiles p
        where p.id = new.author_id and new.decision in ('remove', 'remove_picture');
        update public.profiles p set
          avatar_url = case when new.decision in ('remove', 'remove_picture') then null else p.avatar_url end,
          bio = case when new.decision in ('remove', 'remove_about') then null else p.bio end,
          city = case when new.decision in ('remove', 'remove_about') then null else p.city end,
          display_name = case when new.decision = 'remove_name' then '' else p.display_name end,
          -- the reader chooses another one on the welcome page
          username = case when new.decision = 'remove_name' then null else p.username end
        where p.id = new.author_id;
        removed := found;
      else
        select coalesce(b.cover_url, b.other_cover_url) into old_cover
        from public.books b where b.id = new.book_id;
        update public.books b set cover_url = null, other_cover_url = null, other_cover_shown = false,
          cover_c1 = null, cover_c2 = null
        where b.id = new.book_id and old_cover is not null;
        removed := found;
        -- editions that borrowed the same picture
        update public.books b set other_cover_url = null, other_cover_shown = false,
          cover_c1 = null, cover_c2 = null
        where b.other_cover_url = old_cover;
    end case;
  end if;
  new.tell_author := removed and new.author_id is not null;
  return new;
end;
$$;

comment on function private.decide_report() is
  'The owner decided: removes the content the decision names and lines up the emails.';

create trigger reports_decided before update of decision on public.reports
  for each row when (new.decision is distinct from old.decision)
  execute function private.decide_report();

-- Asks the Edge Function to send what waits. It needs no secret: whoever calls it can only make
-- the waiting emails go out sooner.
create function private.send_report_mails()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  address text;
begin
  for address in
    select distinct r.sender from public.reports r
    where r.mail is not null and r.mail_at <= now() and r.mail_tries < 10
  loop
    perform net.http_post(
      url := address, body := '{"action": "send"}'::jsonb, timeout_milliseconds := 10000);
  end loop;
end;
$$;

comment on function private.send_report_mails() is
  'Asks the Edge Function "reports" to send the emails that wait, if any.';

create function private.follow_decision()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.reports r set decision = new.decision
  where r.id <> new.id and r.decision is null and r.kind = new.kind
    and r.author_id is not distinct from new.author_id
    and r.book_id is not distinct from new.book_id
    and r.message_id is not distinct from new.message_id;
  perform private.send_report_mails();
  return null;
end;
$$;

comment on function private.follow_decision() is
  'Decides the other open reports of the same content the same way and has the emails sent.';

create trigger reports_followed after update of decision on public.reports
  for each row when (old.decision is null and new.decision is not null and pg_trigger_depth() = 0)
  execute function private.follow_decision();

-- ---------------------------------------------------------------------------
-- the emails
-- ---------------------------------------------------------------------------

-- What waits, for the Edge Function. Taken rows wait 10 minutes for the next try, 10 tries in all;
-- the hourly job comes back for them. The owner gets at most one email an hour about new reports.
create function public.take_report_mails()
returns table (
  id bigint,
  mail text,
  kind text,
  reason text,
  decision public.report_decision,
  explanation text,
  picture text,
  book_title text,
  book_slug text,
  sent_at timestamptz,
  reporter_email text,
  reporter_lang text,
  author_email text,
  author_lang text
)
language sql
security definer
set search_path = ''
as $$
  with taken as (
    update public.reports r
    set mail_tries = r.mail_tries + 1, mail_at = now() + interval '10 minutes'
    where r.id in (
      select w.id from public.reports w
      where w.mail is not null and w.mail_at <= now() and w.mail_tries < 10
        and (w.mail = 'decided' or not exists (
          select 1 from public.reports n where n.noticed_at > now() - interval '55 minutes'))
      order by w.id
      limit 50
      for update skip locked
    )
    returning r.*
  )
  select
    t.id, t.mail, t.kind, t.reason, t.decision, t.explanation, t.picture,
    -- the title as the source knows it, not as a reader typed it
    case when b.external_source = 'manual' then b.work_title else b.title end,
    b.slug,
    m.created_at,
    ru.email::text, ru.raw_user_meta_data ->> 'lang',
    au.email::text, au.raw_user_meta_data ->> 'lang'
  from taken t
  join auth.users ru on ru.id = t.reporter_id
  left join auth.users au on au.id = t.author_id and t.tell_author
  left join public.books b on b.id = t.book_id
  left join public.messages m on m.id = t.message_id
  order by t.id;
$$;

comment on function public.take_report_mails() is
  'Takes the emails about reports that wait to be sent. Service role only.';

-- `what` is what was sent: a decision made meanwhile keeps its own emails
create function public.report_mails_sent(ids bigint[], what text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.reports r
  set mail = null, picture = null, noticed_at = case when what = 'new' then now() else r.noticed_at end
  where r.id = any (ids) and r.mail = what;
$$;

comment on function public.report_mails_sent(bigint[], text) is
  'Marks emails about reports as sent. Service role only.';

-- ---------------------------------------------------------------------------
-- jobs and grants
-- ---------------------------------------------------------------------------

create function private.delete_old_reports()
returns int
language plpgsql
security invoker
set search_path = ''
as $$
declare
  deleted int;
begin
  delete from public.reports r where r.decided_at < now() - interval '6 months';
  get diagnostics deleted = row_count;
  return deleted;
end;
$$;

comment on function private.delete_old_reports() is
  'Deletes reports decided more than 6 months ago; a daily job calls it.';

select cron.schedule('send-report-mails', '15 * * * *', 'select private.send_report_mails()');
select cron.schedule('delete-old-reports', '50 3 * * *', 'select private.delete_old_reports()');

revoke all on function
  public.add_report(uuid, text, text, text, text, uuid, uuid, uuid),
  public.take_report_mails(),
  public.report_mails_sent(bigint[], text),
  private.decide_report(),
  private.follow_decision(),
  private.send_report_mails(),
  private.delete_old_reports()
  from public, anon, authenticated, service_role;
grant execute on function
  public.add_report(uuid, text, text, text, text, uuid, uuid, uuid),
  public.take_report_mails(),
  public.report_mails_sent(bigint[], text)
  to service_role;
