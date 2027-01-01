# CLAUDE.md — BuildBookz

A public website where users keep a collection of their physical books, rate and review them, search for books and other readers, swap books and exchange messages. Guests can read everything that is public; writing requires signing in.

- **Brand in the UI:** `BuildBookz`. GitHub repo: `jobefett/BuildBookz` (public). Folder and Angular project: `bookz`.
- **Plan and what comes next:** [PLAN.md](PLAN.md). For visitors of the repo: [README.md](README.md).

## Way of working (mandatory)

1. One piece of work at a time (a phase or a group from PLAN.md). When it is done: test the result yourself, then **ask the user for approval** before the next one.
2. Ask about anything that is unclear or not decided; do not assume silently. Examples in the user's remarks stand for a general problem: solve that, and check it on cases they did not name.
3. **No production data in the repo**: all users, books and reviews are mock data in `supabase/seed.sql`. Production data is never edited by hand; a data fix is a migration.
4. One branch per piece of work, PR to `main`. Commit only after the user approves. `main` is production. Pushing a migration to the cloud database and deploying the Edge Function need the user's approval too.
5. Before something is finished: lint, format, typecheck, tests and build are green; UI changes are checked in the browser.
6. A decision that changes how the code is written goes into this file the same day, **short**. Nothing about production data, accounts or open weaknesses belongs in this file, in PLAN.md or in a commit message, because the repo is public.

## Stack

Angular 22: standalone components, signals, zoneless, SSR · strict TypeScript · Tailwind CSS v4 + our own UI components · Angular CDK (dialog, overlay, a11y) · `@lucide/angular` · typed Reactive Forms + Zod · `@angular/localize` (sr, en) · Supabase (Postgres, Auth, Storage, Realtime, RLS, Edge Functions) · Open Library (books and editions), Wikidata and Wikipedia (titles of translations) · Cloudflare Turnstile (bots), Have I Been Pwned (leaked passwords) · Vitest, pgTAP, Playwright · angular-eslint, Prettier, Husky/lint-staged · GitHub Actions · Vercel.

Environment: Node 24, npm 12, Docker (local Supabase), `gh`. The Supabase CLI is not installed globally: use `npx supabase`.

## Structure

```
src/app/core/       auth, Supabase client, data services, layout, search, SEO, security headers, theme, guide
src/app/shared/     UI components (book, cover, dialogs, rating, …), pipes, form directives
src/app/features/   home, auth, account, books, library, profile, readers, search, stats, friends, trades, messages, legal
src/locale/         messages.sr.xlf, messages.en.xlf
src/styles.css      Tailwind + design tokens (CSS variables)
src/server.ts       Angular SSR (Express) + Supabase server client; api/ssr.mjs runs it on Vercel
supabase/           migrations/, functions/ (lookup-book, reports, _shared), tests/ (pgTAP), seed.sql
public/fonts/       the letters, served from our own site (@font-face in index.html)
e2e/                Playwright
scripts/            backup, images, removing HTML from the browser build
```

## Conventions

- **Components:** standalone, `ChangeDetectionStrategy.OnPush`, `input()`/`output()`/`model()`, `inject()`; control flow `@if/@for/@switch`. No NgModules. Selector prefix `bb-`.
- **State:** signals in services (`signal`, `computed`, `resource`). No NgRx.
- **Feature folders** do not import each other; shared code goes to `shared/` or `core/`.
- **Routes:** lazy (`loadComponent`/`loadChildren`); protected routes via `CanActivateFn`. A guest's write action leads to sign-in.
- **Styles:** Tailwind classes and the tokens from `styles.css`; colours, spacing, radii and shadows only through CSS variables. Component CSS files are allowed where utility classes would be unreadable. Spacing on a 4 px grid. Three palettes (`data-tone`), each light and dark (`data-theme`).
- **Letters:** Literata for book titles, headlines, reviews and bios; Onest for the interface; Figtree only for the wordmark.
- **Accessibility:** everything works with the keyboard, visible focus, WCAG AA contrast. Animations stop when the reader or the device turns them off: styles ask for `[data-motion='off']` and code for `Look.moves()`, never for `prefers-reduced-motion`.
- **Forms:** the Zod schema is the single source of validation. Import it as `import * as z from 'zod'`. `(ngSubmit)` works only with `[formGroup]`; a form with single controls uses `(submit)` and `preventDefault()`.
- **Names:** files `kebab-case`, classes `PascalCase`, no `.component` suffix.
- **Text in the UI:** gender neutral in Serbian; British spelling in English.

### Patterns to follow

- **Lists that can grow** are paged with `pagedResource` (`core/data/paged.ts`) and `bb-load-more`; the server renders the first page.
- **A new list page** gets `data.keep: true` in its route and `onReturn()` for its other resources, so that the way back from a book shows it as it was (`core/layout/kept-pages.ts`).
- **A new query for books** also selects the colours (`cover_c1`, `cover_c2`) and `drawn` (what a cover without a picture shows).
- **A new page** goes into `GUEST_PAGES` or `READER_PAGES` of `e2e/pages.ts` (accessibility, early clicks); one with `requireAuth` also into the list in `e2e/auth.spec.ts`. Pages of one reader are `noindex`.
- **The first load** has a budget of 820 kB. An `@lucide/angular` icon used anywhere lands in it (about 3 kB each), so icons of lazy pages are data (`core/layout/icons.ts`, `features/trades/trade-icons.ts`). Dialogs with forms are loaded when they open. Services in the first load (`Friends`, `Trades`, `Messages` through `Badges`) must not import `Readers` or `Books`.
- **`Auth` only knows who is signed in**, because it is in the first load. Signing in and up, passwords, addresses and deleting are in `Account` (`core/auth/account.ts`), used by lazy pages; what it refuses is told through `authProblem()`.
- **A form that signs in, signs up or sends an email** holds `bb-human-check` and hands `Account` a function that asks for its `token()`, never the token itself: it is good for one request, and `Account` may refuse before it sends one. Supabase refuses the request without it, so the form waits as long as the check works. On any address but our own it uses Cloudflare's test key.
- **Skeletons never show during hydration** (`core/data/settled.ts`), otherwise the server's page flashes and clicks are lost. For the same reason a branch that says "nothing here" (a bare `@else`, `@empty`) waits until the answer is known: `hasValue()`, `ready()`. `e2e/early-clicks.spec.ts` checks it on every page.
- **Fields with a value from the server** use the `bbValue` directive, so that text typed before hydration is kept.
- **Errors of `lookup-book`** are told through `lookupProblem()` (`core/books/lookup-problem.ts`).

## i18n

- Languages: `en`, the **default** (also `x-default` and emails), and `sr`, the language the texts are written in and translated from. The URL says the language: **English has no prefix** (`/books/dune`), Serbian has `/sr` (`/sr/books/dune`); `/en/...` leads to the address without it. Build addresses with `langPath()` (`core/i18n/locale.ts`), never by hand.
- A language picked in the menu is kept in the cookie `bb-lang`, and only the address `/` follows it (`server.ts`). Every other address opens in the language it names.
- **Every** user-visible string goes through an `i18n` attribute or `$localize` with a meaningful ID (`@@home.hero.title`).
- After changing strings: `npm run extract-i18n`, then fill in `messages.en.xlf` by hand.

## Supabase and security

- **RLS is enabled on every table.** Profiles, shelves, reviews and books are public to read (`anon`); writing only when `auth.uid() = user_id`. `books` is written only by the Edge Function (service role). Friendships, trades, contacts and messages are readable only by the readers they concern.
- Every migration **grants explicitly**, column by column where a client writes, also to `service_role`. Views are `security_invoker`. A `security definer` function has `set search_path = ''`, answers only about the caller, and is not executable by `anon`.
- **A reader is an account with a confirmed email address**: the profile is made at the confirmation (`handle_new_user()`), so whatever starts from `profiles` shows readers only. A test that makes a reader sets `email_confirmed_at`.
- **`books` and `user_books` are read by column**: `select('*')` is refused, and a new column needs its own `grant select`.
- Functions for policies, triggers and jobs (`pg_cron`) live in the schema `private`, which the API does not expose.
- **What a reader sends to others is counted** (trigger `private.limit_writes`, avatars by their policy). The answer past a limit is `PT429` with the seconds to wait: services pass it on with `throwTooMany()`, pages say it with `tooManyText()` (`core/data/`). A new table for writing to others gets the trigger too.
- Every policy, grant or trigger change gets a pgTAP test in `supabase/tests/`.
- **Emails** are `supabase/templates/` with the subject in `config.jsonc`, one file for both languages (`lang` in the metadata: of the sign-up, then the choice on the page "Account"). They never show what a reader typed. Their links open a page that waits for a click, because mail programs open links by themselves. The hosted project has its own copy, changed together with the file.
- **A new password is asked for the old one by signing in with it** (`Account.changePassword()`), however the session began. The same sign-in is what `delete_account()` asks for, at most 5 minutes old.
- **Everything of a reader hangs on `profiles` with `on delete cascade`**, so that deleting the account takes it along; files go through the Storage API before that. A new table or bucket follows this, with a line in `22_delete_account.test.sql`.
- **Previews have their own database** with the mock data (`npm run db:preview`), never the production one.
- The schema changes **only** through migrations, never by hand in the dashboard. Order of going live: migration, then the Edge Function, then the merge; a migration that takes away what the live code reads goes after the merge.
- Secrets (`service_role`, any API key) never go into frontend code or git; every `.env*` file except `.env.example` is ignored.
- **Reports:** a reader reports a review, a profile, a message or an edition through the Edge Function `reports`, which stores it (`add_report()`) and sends the emails. The owner decides in the table `reports` in the dashboard (the only production data written by hand), and the triggers remove the content; no page of the site reads that table. The emails that wait are marked in the row (`mail`) and tried again every hour.
- **What goes on the page "Privacy":** a new service, cookie or kind of data about a reader is written there in the same PR, in both languages.
- **`lookup-book`** never trusts data about a book from the browser: it takes an ID and fetches the record itself. Every question to an outside source and every write is counted (`limits.ts`, `take_lookup()`); what the site already has is not.
- **Content Security Policy:** nonce per response, hashes for the fixed inline scripts (`core/security/headers.ts`). After an Angular update the unit tests and `e2e/security.spec.ts` show the new hashes. Zod runs `jitless`, because it would otherwise need `eval`.

## Data model

`profiles` · `books` (one row per **edition**; `story_id` joins the editions of a book) · `user_books` (`owned` | `wishlist`, condition, offered for trade) · `reviews` (1–5, one per reader and book, whichever the edition) · `friendships` · `trade_requests` · `trade_contacts` · `messages` · `conversation_reads` · `blocks` · `reports` (service role only) · `title_lookups` (which book a title in another language belongs to) and `lookup_usage` (how much a reader asked of `lookup-book` and sent to others), both service role only. Views and functions for reading (`book_cards`, `shelf_entries`, `reader_cards`, `trade_board`, `trade_cards`, `friends_feed()`, `similar_readers()`, …) are described in the migrations.

## Commands

| Purpose | Command |
|---|---|
| Dev server | `npm start` (sr) or `npm run start:en` → http://localhost:4200 |
| Lint / format / types | `npm run lint` · `npm run format:check` (`npm run format` fixes) · `npm run typecheck` |
| Unit tests (Vitest) | `npm test` = Angular tests + `npm run test:functions` (the Edge Function's modules on Node) |
| E2E (Playwright) | `npm run build`, then `npm run e2e` (server on :4000). Before another full local run: `npx supabase db reset`. On a busy machine: `--workers=4` |
| Build | `npm run build` → `dist/bookz/browser` (English in its root, Serbian in `sr/`) + `dist/bookz/server`; the browser build must contain no HTML |
| Built app in the preview | configuration `ssr` in `.claude/launch.json` (http://localhost:4000/ and /sr/) |
| i18n | `npm run extract-i18n` → `messages.sr.xlf` |
| Local Supabase | `npx supabase start` / `status` / `db reset` (migrations + seed) / `stop`; Studio http://127.0.0.1:54323, emails (Mailpit) http://127.0.0.1:54324 |
| Database tests | `npx supabase test db` · `npx supabase db lint` (not at the same time) |
| Types from the schema | `npm run gen:types` after every migration |
| Cloud Supabase | The CLI targets the **local** stack; cloud needs `--remote`, e.g. `npx supabase db push --remote`. Functions: `npx supabase functions deploy <name> --remote`; their logs: `npx supabase logs --remote --service functions` |
| Database of the previews | `npm run db:preview` when a PR opens: makes `buildbookz-preview` again from the migrations and the seed, and deploys its Edge Functions. The password of its readers is in `.env.preview.local` |
| Database backup | `npm run backup:db` (cloud) or `-- --local`; the restore order is in `scripts/backup-db.mjs` |
| Images | `node scripts/make-images.mjs` (link preview, icons) |

Local accounts come from the seed: `<username without dot and _>@example.test`, password in `supabase/seed.sql`.

## Tests

- A test with **`@once`** in its name runs on the desktop only. A new test gets it unless the size of the screen or touch matters.
- E2E tests that type right after loading a page use `openHydrated()`; tests that sign in must not use `ana.cita` (`auth.spec` signs her out everywhere).
- Browser tests answer for the Edge Functions themselves (`stubLookup()` in `e2e/support.ts`, `stubReports()` in `reports.spec.ts`). `playwright.config.ts` keeps Turnstile and the list of leaked passwords out of them. A test that changes an account makes its own with `newReader()`.
- After a merge CI does not check the same code again (job `tested`).
- GitHub Actions are named by commit, with the version in a comment; Dependabot proposes updates once a month.
- The rules for `main` ask for the jobs `tested`, `check` and `database`. Renaming one in `ci.yml` blocks every PR until the rules on GitHub name it too.

## Main decisions

| Date | Decision |
|---|---|
| 2026-12-07 | **Angular** instead of the first proposal, Next.js; Supabase for the database, auth, storage and realtime. |
| 2026-12-08 | i18n with one build per language and the language in the URL, from the start. |
| 2026-12-09 | The session lives in cookies and is checked on the SSR server; **every page is rendered per request** and never cached. Sign-up needs a confirmed email. |
| 2026-12-10 | Books enter the catalogue only through the Edge Function; genres are a fixed list of 21 ids, at most 3 per book. |
| 2026-12-12 | Every list that can grow is paged; filters and sorting run in the database. |
| 2026-12-14 | Security headers and a CSP with a nonce on the SSR server. |
| 2026-12-14 | Live updates are **Broadcast from Database** on one private channel per reader; clients cannot send on it. Blocking ends what two readers have open and is not told to the other. |
| 2026-12-17 | Each reader confirms a finished trade for themself, and that moves only their own shelf. |
| 2026-12-19 | Redesign "Čitaonica": an almost colourless interface where the colour comes from the covers; books are shown as covers, a list or a shelf; three palettes, light and dark. |
| 2026-12-20 | The friends feed is worked out from existing data, not from a table of events. |
| 2026-12-21 | A trade says what each side gives: a book, or an explicit gift. An accepted trade can end as "not done" with a reason; nothing moves back by itself. |
| 2026-12-22 | **Every edition is its own entry** with its own owners and trades; ratings, reviews and wishes are shared by the editions of a book (replaces one entry per book). A reader may describe a missing edition, only of a book that was found. |
| 2026-12-22 | No Google Books: its terms do not allow a stored catalogue. |
| 2026-12-22 | A title in another language is found by general steps (Wikidata, then Wikipedia, each checked in Open Library), never by a list of titles in the code. |
| 2026-12-24 | `lookup-book` has limits per reader and, for what it stores, for the whole site. They leave room for a large collection entered in one go; reading goes on when the counter fails, writing does not. |
| 2026-12-26 | The SSR server runs in Frankfurt (`regions` in `vercel.json`), next to the database. The code is under the MIT licence. |
| 2026-12-26 | A profile is made when the email address is confirmed; a username is not reserved before that, and an account not confirmed in 30 days is deleted. |
| 2026-12-26 | One reader sends at most 200 messages an hour (1000 a day), 30 friend requests and 30 trade requests (100 a day each), and keeps 5 avatar files. |
| 2026-12-26 | The site lives at `buildbookz.com`. **English is the default language and has no prefix in the address**, whatever the browser prefers; Serbian is under `/sr` and stays the source of the texts. A picked language is remembered. |
| 2026-12-26 | The link of the confirmation email opens a page with a button, on any device: mail programs open links by themselves, and the link works once. |
| 2026-12-26 | Vercel previews use a second Supabase project with mock data, made again by one command on the developer's machine; GitHub holds no key to a database. |
| 2026-12-27 | Page "Account": a reader changes the password and the address (confirmed on both), picks the language of the emails and deletes the account, at once and with everything in it, also in the conversations and trades of others. Books stay in the catalogue. An email tells of every new password. |
| 2026-12-27 | Cloudflare Turnstile guards the forms for signing in, signing up and emails; it shows only when it wants a click. A new password is compared with Have I Been Pwned from the browser (5 characters of its hash), and let through when the service is silent. |
| 2026-12-30 | Pages "Privacy" and "Terms of use"; the Serbian text is the valid one. The letters come from our own site, not from Google. Reports of content are decided by the owner in the Supabase dashboard, nothing is hidden before that, and closed ones are deleted after 6 months. |
