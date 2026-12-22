# Bookz — plan for building a book collection website (Angular version)

## Context

The project `D:\Practice\Claude Code Projects\Bookz` is empty (no code, not a git repository). Goal: a minimalist, meticulously built public website where a user keeps their own book collection, writes reviews and ratings, and searches for books and other users (to find who owns a book or has similar taste). A visitor who is not signed in can browse the site, search, and see statistics and ratings, but cannot interact (add, rate, send requests) until they sign in. Features such as friends and trading come later, so the architecture must support them from the start.

**Decision:** the frontend is **Angular** (instead of React/Next). The backend and database stay **Supabase**.

## Confirmed requirements
- **Language:** Serbian and English, from the start (i18n).
- **Ratings:** 1–5 stars.
- **Availability:** public website, open registration.
- **Experience:** experienced developer; the plan is concise, without explaining the basics.

## Recommended stack

| Layer | Choice | Why |
|---|---|---|
| Framework | **Angular** (latest stable version, standalone components, signals, zoneless where supported) + **Angular SSR** | Everything built in (router, forms, HTTP, i18n); SSR for SEO of public pages |
| Language | **TypeScript strict** | Type safety |
| Styles | **Tailwind CSS v4** + our own UI components | Minimal, meticulous look without someone else's "Material" style |
| Accessibility (a11y) | **Angular CDK** (dialog, menu, overlay, focus trap) | Official, free a11y primitives; we build our components on top of them |
| Typography / icons | Geist or Inter; Lucide icons (`lucide-angular`) | Clean, neutral look |
| Forms | **Reactive Forms** (typed) + **Zod** validation | The same schema on the client and the server |
| State / data | Services + **signals**; caching in the service | No extra libraries; enough for this scope |
| i18n | **`@angular/localize`** (official), language in the URL: `/sr/...`, `/en/...` | Each language has its own build; SSR and SEO work for both languages |
| Database + auth + storage | **Supabase** (PostgreSQL, Auth, Storage, RLS) | Relational database for "who owns X" and "similar taste"; RLS rules in the database |
| Server-side logic | **Supabase Edge Functions** (Deno) | Calls to Open Library and Wikidata, writing to the catalogue, which clients cannot do |
| Book metadata | **Open Library API** (no key); Wikidata and Wikipedia for titles of translations | Title, author, editions with publisher, year, language and cover. Google Books was dropped on 2026-12-22 (group 5) |
| Search | PostgreSQL `tsvector` + `pg_trgm` | Enough for this scope, no extra service |
| Tests | **Vitest** (unit, or the default Angular test runner if Vitest is built into your version), **Playwright** (e2e) | Fast and reliable |
| Code quality | **angular-eslint**, Prettier, Husky + lint-staged, Commitlint (optional) | Consistent code across Claude Code sessions |
| Git / CI | GitHub + GitHub Actions (lint, typecheck, test, build, e2e) | Standard; PRs get a preview |
| Hosting | **Vercel Hobby** (Angular preset, SSR, preview per PR) | Least configuration; Hobby is non-commercial |
| Errors / analytics | Sentry (free) + Vercel Analytics (free) | Error tracking without extra infrastructure |

**Alternatives:** Cloudflare Pages (hosting, has Angular SSR support); Neon instead of the Supabase database (but then auth and storage must live elsewhere).

### Risks of the Angular + Supabase combination (resolved with a spike in phase 4)
- **Supabase auth on the server (SSR):** there is no official `@supabase/ssr` helper for Angular. Plan: use `@supabase/ssr` (framework-agnostic `createServerClient` with `getAll`/`setAll` cookies), and pass the request/response into the Angular SSR server (Express) through the `REQUEST` and `RESPONSE_INIT` tokens. If the spike fails, fallback: auth on the client only, and public pages are rendered without user data.
- **Angular SSR on Vercel:** verify that SSR works on the first deploy; the fallback is Cloudflare Pages.

### Free services (as found by search, verify before starting)
- **Supabase Free:** 2 active projects, 0.5 GB database, 1 GB storage, 5 GB egress, 50k MAU, no card. Paused after 7 days of inactivity. No PITR or backups (manual `pg_dump`).
- **Vercel Hobby:** free, non-commercial; old unused deployments are deleted above 10 GB.
- **Open Library, Wikidata:** free APIs without a key.
- **GitHub Free**, **Figma Free** (design), **Sentry Developer** (free plan).
- **Domain:** ~10–15 €/year (the only real cost, optional).
- **Not planned:** Render Free (sleeps, ephemeral disk) and Firebase (NoSQL is not a good fit for relational queries).

> Note: the figures come from secondary sources. Before starting, check supabase.com/pricing, vercel.com/docs/plans/hobby and angular.dev.

## Project structure (Angular)

```
bookz/
├─ src/
│  ├─ app/
│  │  ├─ core/            # auth service, Supabase client, guards, HTTP interceptor, global error handler
│  │  ├─ shared/          # UI components (button, input, card, rating, dialog, toast), pipes, directives
│  │  ├─ features/
│  │  │  ├─ home/
│  │  │  ├─ auth/         # login, register, choosing a username
│  │  │  ├─ books/        # catalogue, book detail, book search
│  │  │  ├─ library/      # adding/removing, owned/wishlist
│  │  │  ├─ reviews/      # reviews and ratings
│  │  │  ├─ profile/      # public profile, editing
│  │  │  ├─ search/       # global search (books + users)
│  │  │  └─ stats/        # public statistics
│  │  ├─ app.routes.ts
│  │  └─ app.config.ts
│  ├─ locale/             # messages.sr.xlf, messages.en.xlf
│  └─ styles.css          # Tailwind + design tokens (CSS variables)
├─ server.ts              # Angular SSR (Express) + Supabase server client
├─ supabase/
│  ├─ migrations/         # SQL migrations, RLS policies
│  ├─ functions/          # Edge Functions (lookup-book)
│  └─ tests/              # SQL/RLS tests
├─ e2e/                   # Playwright
├─ CLAUDE.md              # conventions for Claude Code
└─ .github/workflows/     # CI
```

## Data model

- `profiles` — id (= auth.users.id), username (unique, lowercase), display_name, bio, avatar_url, created_at
- `books` — **one row per edition**: id, story_id (the first stored edition of the same book), isbn13 (unique, nullable), title, work_title, authors text[], publisher, published_year (of this edition), first_year (of the book), language, series, pages, cover_url, genres text[] (ids from a fixed, general list of 21, at most 3; sub-genres map onto their parent), external_source, external_id, work_id, added_by (the reader who described it), search_vector; **canonical catalogue**, shared between users
- `user_books` — user_id, book_id, status (`owned` | `wishlist`), condition (`like_new` | `used` | `damaged`, required while the copy is offered), notes, available_for_trade (bool), story_id (written by a trigger), edition_chosen (the reader said which edition it is); unique(user_id, book_id), one wish per story
- `reviews` — user_id, book_id, story_id (written by a trigger), rating (1–5, check constraint), body, created_at, updated_at; one per reader and book, whichever the edition
- `friendships` (phase 10a) — requester_id, addressee_id, status (`pending` | `accepted`), created_at, accepted_at; one row per pair; only the two readers see it; declining, withdrawing and unfriending delete the row (blocking is the separate table `blocks`)
- `trade_requests` (phase 10a) — requester_id, owner_id, book_id (a book the owner offers for trade), offered_book_id (one of the requester's trade books, optional), note (≤ 500), status (`pending` | `accepted` | `declined` | `cancelled`), responded_at; one pending request per reader, owner and book; never deleted
- `trade_contacts` (phase 10a) — user_id, contact (≤ 200): readable only by the reader and their accepted trade partners (a separate table because `profiles` is public)
- `blocks` (phase 10b) — blocker_id, blocked_id, created_at; readable only by the blocker; a block deletes the pair's friendship or friend request and ends their pending trade requests
- `messages` (phase 10b) — id, sender_id, recipient_id, body (1–2000; null once deleted), created_at, deleted_at; readable by the two readers; written only between friends or readers who share a trade request, never across a block
- `conversation_reads` (phase 10b) — user_id, other_id, read_at: how far a reader has read a conversation (unread counts, "Viđeno"); readable by both readers
- `book_stats` (view or materialized view) — number of owners, average rating, number of reviews

**RLS rules:** reading profiles, collections, reviews and books is public (also for `anon`); writing only when `auth.uid() = user_id`. Books can be added/changed only by an Edge Function (service role); users only link books to their own collection.

**Indexes:** GIN on `search_vector` and trigram indexes on `profiles.username` and `books.title`; the unique indexes listed above.

## Key flows

1. **Registration/sign-in:** email + password, optionally Google OAuth. A trigger creates a row in `profiles`; the user chooses a username.
2. **Adding a book:** search by title/author or enter an ISBN → Edge Function `lookup-book` (checks `books`, then Open Library, caches the result) → link in `user_books`. Manual entry as a fallback later (not in phase 5, needs moderation).
3. **Profile page:** avatar, bio, tabs "Owns" / "Wants", reviews, most common genres.
4. **Review:** 1–5 stars + text, one per book per user.
5. **Search:** books (title, author, ISBN), users (username), "who owns book X".
6. **Guest:** all reading is available; write actions (add, rate, review) lead to sign-in.
7. **Statistics:** most owned books, average ratings, most popular genres (`/stats`).

## Build phases (order for Claude Code)

**Phase 0 — Decisions and documentation**
- Confirm the plan; write `CLAUDE.md` (stack, structure, conventions, test/build/lint commands, rules for i18n and RLS).

**Phase 1 — Design**
- Figma (free): 5 key screens (home, search, profile, book detail, sign-in) for desktop and mobile.
- Design tokens: 2 levels of grey, one accent colour, spacing on a 4 px grid, one type scale. Dark mode through CSS variables from the start.

**Phase 2 — Setup**
- `ng new bookz --ssr --style=css` (latest version); TypeScript strict.
- Tailwind v4, Angular CDK, Lucide icons.
- angular-eslint, Prettier, Husky + lint-staged; Vitest and Playwright.
- `@angular/localize` and `messages.sr.xlf` / `messages.en.xlf`; from this phase on, all strings go through the `i18n` attribute.
- GitHub repo; GitHub Actions (lint, typecheck, unit, build, e2e); Vercel project connected to the repo.
- Supabase CLI: `supabase init`, local stack (`supabase start`), `.env.local` (never in git).

**Phase 3 — Database and security**
- Migrations: tables, indexes, `tsvector`/`pg_trgm`, RLS policies, trigger for `profiles`.
- SQL tests for the RLS policies (e.g. user B cannot change user A's collection).

**Phase 4 — Auth, SSR spike and profile**
- **Spike (first):** prove that SSR can read the session from cookies (`@supabase/ssr` + `REQUEST`/`RESPONSE_INIT`) and that a public page renders the guest or the signed-in view. If it fails, apply the fallback from the risks section.
- Pages: sign-in, registration, choosing a username, editing the profile, avatar upload (Supabase Storage).
- Guards (`CanActivateFn`) for protected routes; guest mode for public ones.

**Phase 5 — Catalogue and collection**
- Edge Function `lookup-book` (Open Library, caching in `books`; the Google Books fallback planned here was removed in group 5).
- Book detail, adding/removing from the collection, owned/wishlist status.
- Also delivered: catalogue `/books` with genre tabs, "My library" `/library`, the "Add a book" page `/books/add`.

**Phase 6 — Reviews and ratings**
- Review CRUD; rating component (accessible, keyboard); average rating on the book.
- Decided: any signed-in reader rates any book; stars save at once, the text is written in a dialog; the book page lists written reviews only (ratings without text count in the average).

**Phase 7 — Search and discovery**
- Global search (books, users), "who owns X" page, pagination.
- Public statistics `/stats` with the `book_stats` view.
- Decided: "who owns X" stays a tab on the book page; every growing list is paged with "Show more" (including Open Library results); readers page `/people` and "Similar taste" `/similar` (moved here from phase 10); `/stats` is a menu item.

**Phase 8 — UI polish, i18n and accessibility**
- sr/en translations (`ng extract-i18n`, filling in the `.xlf` files), language in the URL with a switcher.
- Empty states, skeleton loading, responsiveness (mobile first), focus states, contrast (WCAG AA), SEO meta and Open Graph per page.
- Decided: full SEO (description, Open Graph, canonical, hreflang, noindex for pages of one reader, robots.txt and sitemap.xml from the SSR server); skeleton rows while lists load, never during hydration; axe checks of every page in e2e (both themes) instead of a one-off audit.

**Phase 9 — Testing, security, deploy**
- Playwright e2e: register → add a book → rate it → search as a guest.
- Security review (`/security-review`), `/code-review` before merging.
- Production deploy on Vercel; Sentry; manual database backup (`pg_dump` script).
- Done (PR #14): journey e2e test, security headers with a nonce-based CSP (checked in e2e), backup script with a tested restore, Lighthouse in CI. Decided: no Sentry and no staging project (a site for a few friends); email confirmation stays on Supabase's built-in sender, Gmail SMTP is the fallback.

**Phase 10 — Later (outside the MVP)**, split by the user on 2026-12-14:
- **10a — Friends, trade requests, recommendations.** Friends page `/friends` (requests, sent requests, friends with shared books, all paged), a Connect / Accept / Friend ✓ button on profiles, readers and "Similar taste", badges on the menu. Trades page `/trades` (received / sent): a reader asks for a book its owner offers for trade, optionally offering one of their own trade books and a note; the owner accepts or declines, the requester can withdraw; once accepted both see the other's trade contact (a field in "Edit profile"). "Books for you" tab on `/similar` (`recommended_books()`: what the 20 most similar readers rated 4–5, minus the reader's own shelf).
- **10b — Messages** (Supabase Realtime), after 10a is approved; it may replace the trade contact for arranging trades and bring blocking with it. Possibly a mobile app later.
  - Decided (2026-12-14): messages between friends and readers who share a trade request; the trade contact stays and trades, friends and profiles link to the conversation; blocking ends friendships and pending requests and stops messages, friend and trade requests both ways (the blocked reader is not told); "Viđeno" and deleting one's own message. Pages `/messages` (conversations, blocked readers) and `/messages/:username`; menu item "Poruke" with the unread count; live updates through Broadcast from Database on a private topic per reader (the friend and trade counts are live too).

**Phase 11 — Redesign "Čitaonica"** (approved 2026-12-19, done: PR #30, merged 2026-12-20; its five migrations and `lookup-book` version 4 are on the cloud project since the same day)

The look of `design/redesign/final/` moves into the app; routes, data access and rules stay. One branch, `phase-11-redesign`, merged into `main` **once, when every page has the new look**, because `main` is production and a half-changed site would confuse readers. Each step below ends with green tests and the user's review on the preview.

1. **Foundation:** tokens for three palettes × light / dark, Literata + Onest, Figtree for the wordmark; the floating bar with the ribbon, dropdown groups, gear menu, bottom bar on phones; the choices live in cookies read before the first paint (as `bb-theme` today), "as the device" is the default. New CSP hash for the changed inline script. Shared parts: button, field, pill, tabs, dialog, toast, the genre filter button.
2. **Books:** the cover in 3D, the fade over the drawn cover, the three views (Korice, Lista, Polica), the genre filter; catalogue, library, profile, "Knjige za tebe". Migration: two colours per cover in `books`, worked out by `lookup-book` on import and once for the existing books. The genre filter needs counts per list from the database, because lists are paged. *(Done 2026-12-20, migration `cover_colors_and_shelf_genres`.)*
3. **Home, book page and the wall of covers:** guest and signed-in home ("Nedavno na tvojoj polici", "Kod prijatelja", offered books the reader wants), the book page lit by its cover, reviews as quotes. *(Done 2026-12-20, migration `home_and_book_page`.)*
4. **Trades and similar taste:** swap tickets, the board, mini shelves. Migration for the condition of a copy: `user_books.condition` gets the values `like_new` / `used` / `damaged`, a trigger asks for one when a book becomes offered (old offers stay valid), `trade_board` and `trade_cards` return it. *(Done 2026-12-20; migration `copy_condition_and_trade_tickets`.)*
5. **Pages the prototype does not show:** readers, statistics, friends, messages, search, "Add a book", sign-in, sign-up, welcome, edit profile, 404. They get the same parts; a page that needs a new idea gets a small prototype first. *(Done 2026-12-20; the user chose statistics drawn with copies and messages with the list next to the conversation from sketches in `design/redesign/strane/`. Its migration is `genre_shelves`.)*
6. **Finish:** English texts, axe in all three palettes and both themes, Lighthouse (the moving wall and two more font families must not cost performance), the link-preview image, removing the styles of design F, and the cover that flies from a list into the book page (a view transition in the prototype, left out of step 3 because it touches every list). *(Built and committed 2026-12-20. Corrections from the review the same day: the way back from a book, animations on/off, titles on the wall of covers, the tab icon, the menu opens by moving the mouse; migration `friends_books_titles`. Approved the same day.)*

Decided 2026-12-20: the "Kod prijatelja" feed is **worked out from existing data** (shelves, ratings and reviews of friends); a table of events is improvement 16 below.

### Possible improvements (not scheduled; they may never happen)

Collected after phase 9 (2026-12-14), from the user's questions and Claude's notes. None is a bug that blocks use; each is picked up only if the user asks for it.

1. **Catalogue lists only books someone keeps.** *(Done in group 3: `book_cards.listed`; the catalogue, its genre counts and the statistics total count only books someone owns, wants or rated.)* Choosing an Open Library result in "Add a book" stores the book through `lookup-book` before anyone shelves it (the book page needs a row; "the catalogue is the cache", phase 5), so `/books` also shows books with 0 owners (e.g. Eon on production).
   - Idea: the catalogue and its genre counts list only books that someone owns, wants or rated; book pages stay reachable through search and links, so no URL breaks.
   - Notes: a small query change (`book_cards` / `genre_counts` or the catalogue query) plus a pgTAP/e2e check. Deleting unused books instead would break shared links and the sitemap; not recommended.
2. **One book instead of several editions.** *(Done in group 3: `books.work_id` and `books.match_key`; search shows one hit per book and `import` returns the stored row for the same work, ISBN or title + first author. Production had no duplicates, so no merge migration.)* Searching "I Am Legend" returns 5–6 results: Open Library has duplicate works (collections, translations, film tie-ins) and Google Books returns editions; two readers who pick different results create two catalogue rows for the same story, which splits owners, ratings and "Similar taste".
   - Idea, in two steps: (a) merge search results with the same normalized title and first author; (b) store the Open Library work id on `books` and let `import` return the existing row for the same work.
   - Notes: medium effort (migration, `lookup-book` and its tests, the add page). Step (a) is a heuristic and can rarely merge two different books with the same title, so the merged result should keep the most-owned/oldest row. Existing duplicates need a one-time merge migration (move `user_books` and `reviews`, mind the composite keys). Stays within the 2026-12-08 decision (one `books` table, no work/edition split).
3. **Covers appear gracefully.** *(Done in group 4: a cover still loading fades in over 220 ms; cached ones show at once.)* On a list the drawn placeholder covers render first (server side), then each real Open Library cover replaces its placeholder the moment it loads, one by one and without a transition; it reads as "other pictures, then a swap". Measured on production: the order of the books never changes.
   - Idea: fade the real cover in (about 200 ms, off with `prefers-reduced-motion`) in the shared cover component; optionally a plainer placeholder while an image is still loading.
   - Notes: small; check that an image already in the browser cache does not fade on every visit, and keep the "1×1 no cover" handling from phase 8.
4. **Deleting a rating is easy to find.** *(Done in group 2: "Ukloni ocenu" next to the stars on the book page.)* Today a rating is deleted through "Napiši recenziju" / "Uredi recenziju" → "Obriši" in the review dialog; the label does not hint at deleting, and the stars cannot be cleared.
   - Idea: a small "Remove rating" action next to the stars when the reader has a rating (same confirmation dialog).
   - Notes: small; translations in both `.xlf` files, extend `e2e/reviews.spec.ts`.
5. **The name keeps the capital letter typed at sign-up.** *(Done in group 2: the display name is the username as typed; the username and address stay lower case.)* A reader who signs up as "Boban" is greeted as "boban" on the home page and shown as "boban" on the profile and in reader lists, and the profile link is `/u/boban`. Cause: `usernameSchema` lowercases the value (`.toLowerCase()`), and `signUp` sends that lowercased value as both `username` and `display_name` (`core/auth/auth.ts`); `handle_new_user()` also lowercases. The field also accepts capitals silently although its hint says "lowercase letters".
   - Idea: the username (and so the link) stays lowercase on purpose, because it is the unique handle and "Boban" and "boban" must be the same reader; but `display_name` gets the name as typed (trimmed, original case), or sign-up gets its own optional "Name" field.
   - Notes: small; a unit test for the metadata sent, an e2e check of the greeting. Existing readers can already change their display name on "My profile"; no data migration (capitalizing names automatically would be wrong for some).
6. **Faster "Add a book".** *(Done in group 3: "U biblioteku" / "Želim" on every result of "Add a book" and on every catalogue book.)* Today every search result leads to the book page; the reader shelves it there, goes back and searches again, one book at a time. Building a first library this way is slow (asked 2026-12-14).
   - Idea: each result in "Add a book" gets its own actions, "U biblioteku" and "Želim" (import + shelve in one step, a toast, the row shows "U biblioteci ✓"); the title still opens the book page. The query and the results stay, so the next book is one click away. The same two buttons could appear on catalogue rows.
   - Notes: small to medium; a button never inside the row's link (same pattern as `li.bb-index-row`), `lookup-book` import is already idempotent; e2e for adding several books in a row. Optionally later: add by a list of ISBNs.
7. **Back from a book page returns to where the reader came from.** *(Done in group 4: "← {previous page}", and the menu keeps that section.)* A book page always shows "← Sve knjige" (to `/books`) and the menu marks "Knjige" as active, even when the reader came from "My library", a profile, search or "Similar taste" (asked 2026-12-14). The browser's own Back button already returns to the previous page.
   - Idea: the back link uses the previous in-app page ("← Moja biblioteka", "← Pretraga", …, falling back to "Sve knjige" on a direct visit), and the menu keeps the section the reader came from active.
   - Notes: small; remember the previous URL in a small router service (a restored list keeps its filters and tab through the query string). Check that SSR and a direct link still show "Sve knjige".
8. **One font family.** *(Done in group 4: Figtree only; Newsreader is no longer loaded.)* Page titles, subtitles and a few headings use the serif `Newsreader` (`.bb-title`, `.bb-sub`, `font-serif` in some templates), while the menu, lists and book information use the sans-serif `Figtree` (asked 2026-12-14). This mix comes from design F (decision 2026-12-08: sans-serif for book information).
   - Idea: use one family everywhere (probably Figtree), or keep serif only for the home page wordmark. A small prototype in `design/` first, so the user can compare.
   - Notes: small (`styles.css` and the templates that use `font-serif`); drop the unused font file from the page so it is not downloaded; check the heading sizes and the Lighthouse score.
9. **Find books offered for trade.** *(Done in group 5: profile tab "Za razmenu", `/trades` tab "Nude se".)* Today a reader sees their own trade books in "My library" → "Za razmenu", another reader's trade books only as the "za razmenu" label inside their whole shelf on the profile, and there is no list of every book offered for trade (asked 2026-12-14).
   - Idea: (a) a "Za razmenu" tab (or filter) on a reader's profile; (b) a global list of offered books, e.g. a "Za razmenu" tab on `/trades` or the catalogue, each book with its owners and the "Zatraži razmenu" button.
   - Notes: medium; a view over `user_books` where `available_for_trade` (public data already, readable by `anon`), paged 20, a pgTAP privilege test; translations and e2e.
10. **See who wants which book.** *(Done in group 5: book page tab "Ko je želi", `/trades` tab "Traže se", owners offer with "Ponudi razmenu".)* Statistics → "Najželjenije" shows only how many readers want a book; the book page lists owners, not the readers who want it, and there is no global list of wishes (asked 2026-12-14).
   - Idea: a "Ko je želi" list on the book page and a global "Traže se" list (books on wishlists, newest or most wanted first, with the readers), so an owner can offer a trade; possibly "Ponudi razmenu" from there.
   - Notes: small to medium; wishlists are already public (`user_books` is readable by `anon`). Offering a book to someone who wants it would need a new request direction in `trade_requests` (today only the requester asks the owner).
11. **Finishing a trade.** *(Done in group 5: each reader confirms "Razmena obavljena", which moves only their own shelf; `completed` once both confirmed.)* After the owner accepts, both readers see each other's contact and arrange the swap outside the app; the request stays "Prihvaćeno" for ever and both shelves stay as they were (each reader removes or adds the book by hand).
   - Idea: a "Razmena obavljena" action on an accepted request (status `completed`), optionally moving the books: the given book leaves the owner's shelf and lands on the requester's as owned (and the offered book the other way), with a confirmation that says exactly what changes.
   - Notes: medium; a migration (new status, an RPC that moves the shelf rows in one transaction, RLS so each side changes only their own shelf or both must confirm), pgTAP tests, e2e.

Added 2026-12-17, from the user's notes:

12. **The guest home page's books read as books on a shelf.** *(Done in group 4: titles along the spines and two bands per book.)* The paper books on the guest home page (the `.paper-books` SVG in `features/home/home.html`) are plain blocks; it is not obvious at first sight that they are a few books standing on a shelf.
   - Idea: give the spines a little more texture, mainly a short title written along each spine (rotated text), in Serbian on `/sr/` and in English on `/en/`. Everything else (shape, shelf, bookmark, animation) stays as it is.
   - Notes: small; the titles go through `$localize` with their own ids and are filled in both `.xlf` files; the SVG stays `aria-hidden`; check that the text fits the narrow spines, both themes and the mobile size.
13. **English search examples on the English site.** *(Done in group 2: Asimov, Dune, Beograd, Simmons on both sites, chosen from the production catalogue.)* The search page (`features/search/search-page.ts`, placeholder in `search-page.html`) suggests "Andrić" and "Novi Sad" also on `/en/`, where they are left untranslated (the English placeholder is "For example: Andrić, Dune, Novi Sad…").
   - Idea: English examples on `/en/`, e.g. "Asimov" instead of "Andrić" and "New York" instead of "Novi Sad"; the Serbian site keeps its examples.
   - Notes: very small, only `messages.en.xlf` (`search.example.author`, `search.example.city` and the placeholder). An example should find something: check that the catalogue has an Asimov book; a city with no readers returns nothing, which is acceptable for an example but worth knowing.
14. **A tidier side menu.** *(Done in group 4: folding groups Istraži · Moje · Društvo; guests see only public items.)* The side menu has ten items of equal weight in one list (Početna, Knjige, Čitaoci, Sličan ukus, Statistika, Prijatelji, Razmene, Poruke, Moja biblioteka, Moj profil), and a guest sees all of them, including five that only lead to sign-in. It feels crowded and every item stands on its own.
   - Idea: Claude first proposes logical groups for the user to choose from, for example **Istraži** (Knjige, Čitaoci, Statistika), **Moje** (Moja biblioteka, Moj profil, Sličan ukus) and **Društvo** (Prijatelji, Razmene, Poruke), with Početna on top. Either as headings with items under them, or as collapsible submenus as in design B (`design/b-urednicki/`, `<details>` groups). Groups that only make sense when signed in (Moje, Društvo) are hidden from guests, who get a "Prijavi se" call instead.
   - Notes: small to medium; a prototype in `design/` first so the user can compare. Badges must stay visible on a collapsed group (sum on the group heading), the active page opens its group, keyboard and screen readers must work (`<details>`/`<summary>` or `aria-expanded`), the marker animation follows the new structure; the mobile drawer uses the same groups. Check the e2e tests that click menu items and the axe checks.
15. **Keep the Supabase project from pausing.** Supabase Free pauses a project after 7 days without enough database activity; the site then has no database until someone restores it in the dashboard (asked 2026-12-17).
   - What counts: Supabase's docs speak of "user database activity" without a precise definition; Supabase staff describe it as real queries or transactions, not open connections. So reads count as long as they reach the database: every page the SSR server renders queries it, and so do real visitors. A week in which nobody opens the site is the risk.
   - Idea: a scheduled GitHub Actions workflow (e.g. every 3 days) that makes a small real query through the REST API with the publishable key (e.g. `site_totals`), and fails visibly if the database does not answer. No secret is needed, as the key is already public "config".
   - Notes: small. GitHub disables scheduled workflows in a public repository after 60 days without commits, so the workflow must be re-enabled then (GitHub sends an email first). A paid plan is never paused; restoring a paused Free project is possible for up to a year. `pg_cron` inside Supabase is not a reliable keep-alive (sources disagree on whether it counts).

Added 2026-12-20, from the redesign (phase 11, step 3):

16. **A table of events for the "Kod prijatelja" feed.** The feed on the signed-in home page is worked out from what is stored anyway: books friends put on a shelf, rated or reviewed, by the time of those rows. It shows only the present state: a book taken off a shelf disappears from the feed, a changed rating keeps its first date, and "marked as read", "offers for trade", "finished a trade" or "became friends" leave no time of their own.
   - Idea: `activity_events` (who, what kind, which book or reader, when), written by triggers on `user_books`, `reviews`, `trade_requests` and `friendships`; the feed reads it, and the same rows can feed **notifications** ("Ana nudi knjigu koju želiš", "Marko je prihvatio razmenu") with a "seen" mark per reader.
   - Notes: medium to large; a migration with RLS (friends only, blocked pairs left out, private kinds such as trades only to the two readers), triggers that do not repeat an event when a reader clicks back and forth, deleting old rows (e.g. after 6 months), a one-time fill from the existing rows so the feed does not start empty, pgTAP tests. The feed's page and its component stay as they are, only its source changes.
   - **Best moment (Claude's proposal):** after phase 11 is in production, together with notifications, as a group of its own. Not earlier, because step 4 still changes trades (the triggers would be written twice) and the feed's look may change in the reviews; not for the feed alone, because for a few friends the existing data is enough. A reason to start sooner: the feed query becomes slow, or the friends ask for news the existing data cannot show.

Added 2026-12-20, the user's ideas from the review of phase 11, step 6 (for later, nothing is decided yet):

17. **A mini guide for new visitors.** Very short and effective: from the first moment a visitor understands what the site is about and wants to take part. It must be catchy.
   - Idea: a question mark in the bar that starts a point-and-click guide: three or four stops (your shelf, who has the same books, swap them) on the real page, each one sentence long. On the first visit it offers itself once, and it can be skipped at any step. The last stop asks for something the visitor can do at once, such as choosing three books they own, which then wait on their shelf after they sign up.
   - Notes: medium. A prototype first, because the words and the first seconds decide whether it works. Open: for guests only or also after sign-up; a form that asks questions ("What are you reading?") or a guide that points at things. It must work with the keyboard and on phones, stand still with animations off, and stay out of the first load.
   - **Done 2026-12-20** (PR #32, merged 2026-12-21): a strip on the guest home asks which of five books the visitor has at home; one click opens three short scenes (the book on their shelf and in the catalogue of all shelves, a reader nearby who wants it, the swap). A guest's choice waits on their shelf until they sign up, a reader's is added at once (changed 2026-12-21: the guide puts nothing on a shelf any more); the gear's "Kako radi BuildBookz" starts it again. With it, "Dodaj knjigu" explains how books come in and shows books from outside the site apart, and search offers to look beyond the site. Details in CLAUDE.md (decisions of 2026-12-20). **Replaced 2026-12-21** by the quick guide of feedback group 3 (six steps along the menu, see "Group 3 — guide").
18. **A book's title in another language.** The same book, the same copy or a different one, under another name ("Zadužbina" / "Foundation"). Today one story is one row with one title, so a reader who owns the translation sees the other title, and a translation that Open Library keeps as a separate work becomes a second book.
   - Idea: a table of titles per book (language, title, perhaps the ISBN of that edition); search finds the book by any of them, the book page shows the others under the main title, and a reader can choose which one their copy has.
   - Notes: medium to large; builds on improvement 2 (`books.work_id`, `match_key`). Open: which title the catalogue shows on `/sr` and `/en`, and who may add one (from Open Library's editions on import, or readers by hand, which needs moderation). Existing pairs need a merge migration (`user_books`, `reviews`, trades).
19. **Readers add their own picture of a book.** For books without a cover, or with the cover of another edition.
   - Idea: a photo of the reader's own copy, shown on their shelf and in trades, where it also proves the condition; the catalogue's cover stays as it is. A reader's photo as the cover of a book that has none would be a second step.
   - Notes: medium. A Storage bucket like `avatars` (resized in the browser, size limit, only our own addresses shown), RLS, deleting the file with the copy; the colours of the cover can be worked out from the photo. A picture everybody sees needs moderation or at least a way to report it; a photo of the reader's own copy does not need it as much.
20. **A footer with the basics.** Today there is one line at the bottom of the page.
   - Idea: what BuildBookz is in one sentence, links (books, readers, trades, statistics, the mini guide), contact, where the book data comes from (Open Library, Google Books), privacy and terms in plain words, language.
   - Notes: small, except for the texts on privacy and terms, which the user must approve. Best together with 17, because the guide and the footer answer the same questions.
   - **Done 2026-12-21 in part** (feedback group 3, with the quick guide): the sentence about the site, Istraži (Knjige, Čitaoci, Sve razmene, Statistika), Pomoć (Brzi vodič, "Detaljno uputstvo (uskoro)" as text), where the book data comes from, language. Still open: contact, privacy and terms.

Added 2026-12-21, from the feedback round:

21. **Ratings of readers after a trade.** A trade that was not done (wrong book, condition not as described, the other reader did not come) should cost a reader their good name; the user wants ratings of readers later.
   - Idea: after a finished or failed trade each side may rate the other (e.g. 1–5 and a short note); a reader's profile shows the average and the number of trades.
   - Notes: medium; a table of ratings tied to `trade_requests` (one per side and trade), RLS so only the two readers of a closed trade can rate, an answer or report for unfair ratings, pgTAP tests. Builds on group 2 of the feedback round ("Razmena nije obavljena" with a reason).

Added 2026-12-21, after testing group 2 on production:

22. **A colour for every trade status.** On the tickets of "Moje razmene" only "Čeka odgovor" (yellow), "Dogovoreno" (green) and "Nije obavljena" (red) have a colour. "Razmena obavljena", "Povučeno" and "Odbijeno" are all the same grey. In testing, a withdrawn trade was taken for a finished one.
   - Idea: "Nije obavljena" stays red and "Razmena obavljena" becomes green. "Povučeno" and "Odbijeno" get two different quiet shades, so they are told apart at a glance. "Dogovoreno" then needs a colour of its own (for example the accent), because green would mean "done". A closed ticket may also get a small icon next to its status.
   - Notes: small; `trade-ticket.css` (`[data-status]`) and perhaps new tokens in `styles.css` for every palette, light and dark. Every pair must keep 4.5:1 contrast (`e2e/a11y.spec.ts`, `e2e/contrast.spec.ts`), and the component style budget is 4 kB.

#### Order of work (agreed 2026-12-17)

The improvements are done in five groups, **one group at a time**: one branch and one PR per group (like a phase), the items of a group together. Groups do not run in parallel, because almost every group changes `messages.sr.xlf` / `messages.en.xlf` and every group needs the user's review; the only exception is group 1, which touches neither the app nor the translations.

**Order chosen by the user (2026-12-17): 1, then the rest from the hardest down: 5 → 4 → 3 → 2.** Group 1 stays first because it protects production and is tiny. Hardest first also means the grouped menu (14) and the back link (7) in group 4 already cover any pages that trades 2 adds. The cost: the small fixes of group 2 wait longest, and editions (2) wait longer, so a few more duplicates may need merging.

| Group | Items | Size | Why here |
|---|---|---|---|
| 1. Supabase keep-alive | 15 | small | Protects the site already in use; only a GitHub Actions workflow. Done first. |
| 2. Small fixes | 13 (English search examples), 4 (remove a rating), 5 (name keeps its capital) | small | Three quick, independent changes the friends notice at once. |
| 3. Adding books and the catalogue | 6 (faster "Add a book"), 2 (one book instead of several editions), 1 (catalogue only books someone keeps) | medium | All three touch "Add a book", `lookup-book` and the catalogue. Editions (2) before many duplicates pile up; later they need a merge migration. |
| 4. Look and navigation | 14 (grouped menu), 7 (back to where the reader came from), 8 (one font), 12 (spine titles), 3 (covers fade in) | medium | Prototypes in `design/` first, chosen in one review. 14 and 7 together: both decide which menu item is active. |
| 5. Trades 2 | 9 (books offered for trade), 10 (who wants which book), 11 (finishing a trade) | medium to large | All change trades; 10 and 11 both change `trade_requests`, so one migration instead of two. |

The table lists the groups by number; the work order is 1, 5, 4, 3, 2. Done: group 1 (PR #24), group 5 (PR #25), group 4 (PR #26), group 3 (PR #27), group 2 (PR #28). Every group is done.

Claude's other observations (no action planned):

- **Email:** custom SMTP is off and Supabase's documentation says the built-in sender delivers only to organization members (about 2 emails an hour), yet it delivered confirmations to outside addresses (checked 2026-12-14: a friend's confirmation came from Supabase Auth). If friends stop receiving confirmation emails, switch to Gmail SMTP with an app password (dashboard only, no code).
- **Availability:** Supabase Free pauses a project after 7 days without activity; the site then has no database until it is resumed in the dashboard. A keep-alive is improvement 15.
- **Backups** are manual (`npm run backup:db`); the newest dump only covers data up to the day it was made.
- **CSP hashes** of the fixed inline scripts depend on the Angular and Beasties versions; after an Angular update the unit tests and `e2e/security.spec.ts` show the new hashes to put into `core/security/headers.ts`.
- **A page left open during a deploy** asks for files of the old build, which are gone, so a link to a page it has not opened yet does nothing until the reader reloads (seen locally 2026-12-20). The fix is small: reload the page at the new address when loading a part of it fails.
- **`lookup-book`** has no per-reader rate limit; any signed-in reader can import many books. Acceptable for a few friends.
- **Account deletion** does not exist yet (asked 2026-12-14, not chosen for this list); accounts are removed in the Supabase dashboard (Authentication → Users), and the profile, shelf and reviews follow by cascade.

### Feedback round (2026-12-21)

The user tried the site with several people and wrote down twelve items. Items marked *fix* are done as described; items marked *prototype* first get Claude's opinion and questions, then a prototype in `design/` for the ones the user confirms.

1. *Fix.* **Trades: an owner's offer is not a gift by default.** Today "Ponudi razmenu" to a reader who wants the book reaches them as a gift; nothing can be added in return. The offer must be able to ask for one of the other reader's books, unless the owner explicitly offers it as a gift. And an accepted trade that went wrong (wrong book, condition not as described, …) needs "Razmena nije obavljena" with a reason, next to "Razmena obavljena".
2. *Fix.* **The counts on the tabs of `/trades` lag behind.** A book offered while the page is open appears in the list when the tab changes, but the tab's count stays one short.
3. *Fix.* **No "Pročitano".** The tab goes from "Moja biblioteka" and profiles, and so does the number of read books above them.
4. *Prototype.* **A guide that explains the site.** Testers did not understand the mini guide. It needs a short description of what the site is, step by step rather than abstract, a visible "Brzi vodič" label, and at the end a note that it is only a quick overview; a link "Detaljno uputstvo (uskoro)" in the footer. Related: improvement 20 (a footer with the basics).
5. *Fix.* **The guide puts nothing on a shelf.** Choosing a book in "Koju od ovih imaš kod kuće?" only shows how the site works.
6. *Fix.* **The shelf buttons on covers are always visible**, a little dimmer while the pointer is on the cover, whole under the pointer.
7. *Fix.* **"Sličan ukus" moves to the Društvo menu.**
8. *Prototype.* **Trades split in two:** Društvo → Razmene holds the global lists (Nude se / Traže se, perhaps renamed, and a new description); Moje → Razmene holds the reader's own received and sent requests.
9. *Prototype.* **Sign-in with social accounts** (several providers).
10. *Prototype.* **Every edition its own entry again.** Some readers care about the edition and printing of their copy; reverses "one catalogue book per story" (2026-12-18) in some form.
11. *Prototype.* **Books in other languages.** "Točak vremena" finds nothing today; Serbian editions cannot be added. Complexity, risks, data sources, covers and alternatives (e.g. the reader's own photo, or a Serbian edition with the rest from the global data). Related: improvements 18 and 19.
12. *Dropped by the user on 2026-12-22.* **Series** ("Dina", "Zadužbina", "Točak vremena") recognisable on the shelf: similar colours, the same height, or another mark. What stays: when the source names a series, the book page shows it in one line (part of group 5).

**Order agreed 2026-12-21**, one group at a time, one branch and PR each. Before each group Claude asks every open question and lists what the user must do outside the code (accounts, dashboards).

| Group | Items | Why here |
|---|---|---|
| 1. Quick fixes | 2, 3, 5, 6 | Small, independent and visible at once; 5 stops the guide from writing to real shelves. |
| 2. Menu and trades | 7, 8, 1 | Same menu, same trade pages and tickets; the new states of 1 live on the new "Moje razmene" page of 8. One prototype; 1 needs a migration. |
| 3. Guide | 4 | After group 2, because the guide describes the menu and pages that group 2 changes. |
| 4. Social sign-in | 9 | Independent; each provider needs an app the user creates in its console, which can be prepared during the earlier groups. |
| 5. Catalogue: editions, languages, series | 10, 11, 12 | The decision on 10 decides 11 and 12 (a Serbian edition is an edition of the same story; a series belongs to the story). Largest change (data model, `lookup-book`, production books); research first, so its discussion may start earlier. |

**Changed by the user on 2026-12-22:** after group 3 comes group 5, then group 4. Group 5 is done; group 4 (social sign-in) is the last one.

Group 1: **done**, PR #34 (merged 2026-12-21; no new migration). With it, at the user's request: the title on a **drawn cover** starts under the shelf buttons (a list with buttons sets `--bb-drawn-top: 48px`), because the always visible buttons covered it.

#### Group 2 — menu and trades (items 7, 8, 1): decided 2026-12-21

The user's answers to Claude's questions. Next step: **a prototype** in `design/` (local) that shows the menu, both trade pages and the new ticket states; the user chooses, then one branch and PR, a migration, tests.

**Menu (7, 8):**
- The group "Moje" becomes **"Personal"** in English (Serbian keeps "Moje"): **Moja biblioteka · Moj profil · Moje razmene** (My library · My profile · My trades).
- **Društvo** (Social): **Prijatelji · Sličan ukus · Sve razmene · Poruke** (Friends · Similar taste · All trades · Messages). "Sličan ukus" leaves the personal group.
- The badge with requests waiting for an answer moves with the personal page.

**Pages (8):**
- **"Sve razmene" / "All trades"** at `/trades`: the global lists of every reader, tabs **Nude se / Traže se** (Offered / Wanted) as today, the genre filter, and a new description that says these are the offers and wishes of all readers. Public, as today.
- **"Moje razmene" / "My trades"** at `/trades/mine`: tabs **Primljeni / Poslati** (Received / Sent) with the swap tickets, signed-in readers only. No tab for the reader's own offered books: "Moja biblioteka → Za razmenu" already lists them. Old addresses `/trades?tab=received|sent` lead to the new page.

**Trade flow (1):**
- **An owner offers a book to a reader who wants it:**
  - The owner may choose **"Poklanjam"** (a gift): the other reader only accepts or declines.
  - Otherwise, if the other reader has books marked for trade, **the owner picks one of them** as what they get back; the other reader accepts or declines.
  - If the other reader has no book marked for trade, **they choose a book of their own to give** when they answer, and **the owner then confirms** (accepts or declines) the swap.
- **A reader asks an owner for a book:** they must offer one of their books, or explicitly choose **"Molim kao poklon"**. A request with nothing in return is no longer possible without that choice. (Today it reaches the owner as "Ništa, poklon".)
- **"Razmena nije obavljena"**, next to "Razmena obavljena" on an accepted trade, for either side: it ends the trade for both, with a **reason**: "Knjiga nije u opisanom stanju", "Nije ta knjiga (drugo izdanje ili druga knjiga)", "Drugi čitalac nije došao", "Odustajem", "Drugo" with a short text. The other side sees the reason; it is shown nowhere else. If the other side had already confirmed "obavljena" (and so moved their own shelf), it is still allowed: they are told, with the reason, and **nothing is moved back automatically**; readers correct their own shelves. Ratings of readers after trades may come later (improvement 21).
- Needs a migration on `trade_requests` (the gift choice, the book chosen in an answer and the owner's confirmation, the new state and its reason), RLS on both USING and WITH CHECK, pgTAP tests, and a push to the cloud database **after the user's OK**, before the merge.

**Answered 2026-12-21 (nothing is open any more):**
- The Serbian name of the personal group **stays "Moje"** (the user may change it later); only English changes to "Personal".
- A reader who offers a book in return (asking for a book, or answering an owner's offer when they have no book marked for trade) may choose **any book they own**, and says what condition the copy is in, as for every offered copy. Books already marked for trade come first in the choice.

**Prototype chosen 2026-12-21** (`design/menu-trades/`): the description of "Sve razmene" is variant A; an owner's offer answered with the other reader's own book stays in "Poslati" (its tab then counts what waits for the reader's confirmation). The prototype's other details were accepted as shown (see CLAUDE.md, 2026-12-21).

Group 2: **done**, PR #35 (merged 2026-12-21; migration `trades_3`, details in CLAUDE.md, pushed to the cloud database the same day, before the merge).

**What the user does outside the code:** review the prototype; approve the migration push to the cloud database; do not try trades on Vercel preview links (they write to the production database). No accounts or dashboards are needed.

#### Group 3 — guide (item 4): decided 2026-12-21

The user's answers to Claude's questions: the guide explains the site step by step, 5–6 steps, light and quick to follow ("20 seconds" was figurative); the label "Brzi vodič" on the invitation, in the guide and in the settings; offered to guests before sign-in and to readers after their first sign-in, easy to close, and it says where it waits (the settings and the footer); at the end "Ovo je bio samo brzi pregled. Detaljno uputstvo stiže uskoro."; in the footer "Detaljno uputstvo (uskoro)" as text without a link, and the footer's basics (improvement 20) now, without privacy, terms and contact.

**Prototype chosen 2026-12-21** (`design/quick-guide/`, three variants over the captured guest home: A the old story with one book plus an introduction and an end, B six steps along the menu, C a tour over the real page): **B**; C was liked too. Details in CLAUDE.md (2026-12-21). A reader is offered the guide while their shelf is empty. No migration.

**What the user does outside the code:** review the prototype. No accounts, dashboards or migrations are needed.

Group 3: **done**, PR #36 (merged 2026-12-21; details in CLAUDE.md): the guide in six steps, the strip for guests and for readers with an empty shelf, "Brzi vodič" in the settings and in the footer, the footer with the basics. No migration.

#### Group 5 — catalogue: editions and languages (items 10, 11): done, PR #38, live since 2026-12-22

**Decided 2026-12-22:** every edition is its own entry (own cover, publisher, year); item 12 is dropped; a series is only one line of text on the book page, when the source has it.

**The user's answers, 2026-12-22:** points 1–5 of the proposal below are accepted for the prototype: ratings, reviews, wishes and similar taste stay shared by all editions; an edition may be entered by hand, but only for a book that was found; the photo of a cover (point 6) comes later.

**Prototype** (`design/editions/`, local; real editions from Open Library, invented readers): "Dodaj knjigu" with four searches, the list of editions, "Dodaj svoje izdanje", the book page, the catalogue. Chosen by the user on 2026-12-22:
- "U biblioteku": **A**, it asks for the edition first, plus a button to choose it later ("Izaberi izdanje kasnije"), for a reader in a hurry.
- Years on the book page: **A**, two sentences.
- No Google Books.
- Also: on tablets the cover on the book page starts level with the title, and the quick guide says what is new.

**Built** (branch `group-5-editions-languages`, migration `editions`, decisions of 2026-12-22 in CLAUDE.md): the edition dialog and the form for one's own edition, the book page with both years, the other editions and their owners, one line per book on "Dodaj knjigu", Serbian titles through Wikidata, the list of copies without a chosen edition in "Moja biblioteka", editions named in trades and lists, steps 2 and 3 of the quick guide.

**Went live on 2026-12-22:** merge, then the migration `editions` and `lookup-book` version 5 within a few minutes. 36 production books became 35 stories (the two entries of "To Kill a Mockingbird" are editions of one book now); all 40 copies and 3 reviews kept. Every copy that was already on a shelf keeps its edition and is listed as not chosen yet.

Details that were not in the talks: audio and electronic books are left out and an ISBN is shown once ("Dune": 156 → 128); "Promeni izdanje" moves the reader's copy with its condition and offer (needed for today's shelves, whose editions the site picked); the publisher and year stand under a book in lists only when it has several editions on the site; "Ko je ima" shows this edition first, then the others; an edition entered by a reader may be corrected while only they have it.

**Corrections after it went live** (2026-12-22, seven remarks by the user, branch `corrections-after-group-5`, before group 4; details in CLAUDE.md):
1. The quick guide names the main search too, and speaks of a title "in your language", not only Serbian.
2. The way back through a chain of similar books keeps every page, and the cover flies to its place each time.
3. Covers without a picture: the edition is written on them, over the shade of another edition's cover or a motif of the genre (variant D, with C inside it).
4. The title of a book from outside the site only shows information; the catalogue lists only books somebody owns.
5. The covers behind the trade pages: all offered and wanted books.
6. One's own edition may borrow the cover of another one, visibly cut by its own title ("Prelomljeno").
7. "Plavi mars", "Crveni mars", "Plamen nad ponorom", "Neuromanser", "Neuromant" are found (Wikidata, then Wikipedia), and the part "Izvan našeg sajta" is always shown.

Second round, the same day, after the user tried it:
1. The description of a book from outside the site is folded under "Originalni opis".
2. The covers drifting behind the headers are drawn like the ones in the lists.
3. The search by a translated title is general, with no title written in the code (steps in CLAUDE.md). Measured with translated titles: a list of 91, also used to improve the search, went from about 67 found to 84; a second list of 90, used only to check it, has 79 found (88 %; five of them counted by hand: three shown under a Polish, French or Portuguese title, one as the first book of its series, one as the first part of the novel). For two more it offers the books of the right author. Not found: titles neither Wikidata nor the Wikipedias of the region name, such as "Kratka povest vremena" and "Misliti, brzo i sporo"; COBISS would know them, but it refuses automatic requests.

Third round, the same day, after the user tried the preview:
1. Every search takes Serbian words with accents, without them, with "dj" for "đ" and in Cyrillic. Measured with the titles of both lists that have accents, typed without them: 30 of 34 and 25 of 30 come first, one more second. "Covek praznih saka" offers the books of Ursula K. Le Guin, with "The Dispossessed" among them, in both spellings. The seven that are missed were asked with accents too: six are missed there as well, and only "Sveopšta istorija beščašća" is offered (among the books of Borges) with accents and not without them.
2. "Izvan našeg sajta" no longer shows the results of the previous search while the new one is running.
3. A cover over the picture of another edition has its title at the top again, and the author and the edition at the bottom.

Going live, each step after the user's OK: `npx supabase db push --remote` (migrations `drawn_covers` and `title_lookups_work`) and `npx supabase functions deploy lookup-book` (version 6, then version 7 for the third round) were done on 2026-12-22. Left: the merge.

**What the history says:** the merge was asked for on 2026-12-14 (improvement 2) and built on 2026-12-18 (PR #27, migration `book_works`). Before it, search already showed one hit per Open Library work, through its best edition; several editions appeared only because Open Library keeps some books as several works. So going back needs something new: a way to choose the edition. The 36 production books each already hold one edition (record, publisher, year), so none has to be split.

**Measured 2026-12-22:**
- Open Library has 156 editions of "Dune" (108 English, 70 of them with a cover, ISBN and date), 319 of "The Fellowship of the Ring", 26 of "Hyperion". One request returns them all.
- Books in Serbian: 48,515 works, 2,499 with a cover (5 %). Laguna: 397 works, 140 with a cover. German for comparison: 489,336 works with a cover.
- A sample of 24 titles: all 9 Serbian novels were found, almost none with a cover; of 15 translated novels, 8 had no Serbian or Croatian edition at all ("Zadužbina", "Dina", "Zenica sveta", "Majstor i Margarita", "Lovac u žitu", "Ubiti pticu rugalicu", "Alhemičar", "Ime ruže").
- Wikidata knows the Serbian names of foreign books (5 of 5 tried, among them "Točak vremena" and "Zadužbina"), but limits quick requests, so its answers must be stored.
- The first year of a book is in the Open Library search (`first_publish_year`); mostly right, sometimes wrong ("Legacy" by Greg Bear says 1960 instead of 1995).
- The series is free text on some editions (48 of 156 for "Dune", written in many ways).
- **Google Books in Serbian**, measured without a key through its lookup by ISBN: of 177 Serbian ISBNs taken from Serbian Wikipedia (Laguna, Vulkan, Čarobna knjiga, Dereta, Geopoetika) Google knows 130 (73 %), Open Library 43 (24 %); a cover: Google 2, Open Library 14. The sample leans towards books cited in articles.
- **Google's terms:** the general API terms forbid building databases or permanent copies from what the API returns; the Books branding rules ask for "Powered by Google" and a link next to every result, and results must not be reordered. Our catalogue stores books, so Google Books does not fit as a source of the catalogue. The fallback in `lookup-book` never ran (no key; production has no Google rows).
- COBISS: no public API or licence for the records and covers was found.

**Claude's proposal (accepted, except point 6, which comes later):**
1. A search result is one line per book; "Izaberi izdanje" opens its editions (cover, publisher, year, language, ISBN); an ISBN leads straight to its edition.
2. What belongs to the story is shared by its editions (rating, reviews, similar taste, wishes, "Druga izdanja"); what belongs to the copy is separate (cover, publisher, year, owners, trades). Editions are connected by `books.work_id`, which stops being unique.
3. Both years on the book page: "Prvi put objavljeno 1965" and "Ovo izdanje: Berkley, 1978"; one line when they are the same.
4. Search by the Serbian title finds the book through Wikidata's names even when no Serbian edition exists; results show editions of every language, the one matching the typed title first, each with its language.
5. "Mog izdanja nema na listi": the reader adds title, publisher, year and language to a book that was found; authors, genres and first year come from the book. This changes "no manual book entry" (2026-12-10). No other country needs code of its own.
6. A reader's photo of the cover (improvement 19) as a later step; it is the only realistic source of covers for most Serbian editions.

**Claude's recommendation on Google Books (accepted):** no key. Take the unused fallback out of `lookup-book` and "Google Books" out of the footer's "Podaci o knjigama".

**What the user does outside the code:** nothing required. Optional: ask publishers (Laguna, Vulkan, …) for permission to show their covers.

### How to work with Claude Code
- One phase = one or more tasks; for each phase first plan mode, then implementation.
- One branch per phase, PR to `main`, Vercel preview before merging.
- After each phase: tests + `/code-review`; consistent commit messages.
- `CLAUDE.md` is updated whenever a decision is made.

## Plan verification
- Every phase has a verifiable result: `supabase db reset` passes, `ng test` and `ng e2e` are green, `ng build` passes for both languages, the Vercel preview works.
- After phase 4: SSR spike proven (a guest sees the public view, a signed-in user sees their own).
- After phase 9: manual test as a guest, as user A and as user B (B must not be able to change A's collection; a guest must not be able to rate).
- Lighthouse on a public page (SEO, a11y ≥ 90).
