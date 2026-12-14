# CLAUDE.md — BuildBookz

A public website where users keep a collection of their physical books, rate and review them, and search for books and other readers ("who owns X", similar taste). Guests can read everything; writing requires signing in.

- **Brand in the UI:** `BuildBookz`. GitHub repo: `jobefett/BuildBookz` (public). Folder and Angular project: `bookz`.
- **Source of truth for the plan:** [PLAN.md](PLAN.md) (phases, stack, data model). Concept document: [Concept Idea/plan_platforme_knjige.md](Concept%20Idea/plan_platforme_knjige.md). Visual sketches: `Concept Idea/`, `AssetsIdeas/`.
- This file is updated as soon as a decision is made (section "Decisions").

## Way of working (mandatory)

1. Work **phase by phase** following PLAN.md. At the end of each phase: test the result yourself, then **ask the user for approval** before the next phase.
2. Ask about anything that is unclear or not decided; do not assume silently.
3. **No production data:** all users, books and reviews are mock data (`src/mocks/` until Supabase existed; from then on `supabase/seed.sql`). Mock and seed data must use the same IDs and shape as the real model.
4. One branch per phase (`phase-N-short-description`), PR to `main`. Commit only after the user approves.
5. Before a phase is finished: lint + typecheck + tests + build must be green; check UI changes in the browser.

## Stack

Angular (latest stable, currently 22.x) — standalone components, signals, zoneless, SSR · TypeScript strict · Tailwind CSS v4 + our own UI components · Angular CDK (dialog, menu, overlay, a11y) · `@lucide/angular` (the old `lucide-angular` does not support Angular 22) · typed Reactive Forms + Zod · `@angular/localize` (sr, en) · Supabase (Postgres, Auth, Storage, RLS, Edge Functions) · Open Library (primary) + Google Books (fallback) · Vitest + Playwright · angular-eslint + Prettier + Husky/lint-staged · GitHub Actions · Vercel Hobby.

Environment: Node 24, npm 12, Docker (for local Supabase), `gh`. The Supabase CLI is not installed globally: use `npx supabase`.

## Structure

```
src/app/core/       auth, Supabase client, guards, interceptor, error handler
src/app/shared/     UI components (button, input, card, rating, dialog, toast), pipes, directives
src/app/features/   home, auth, books, library, reviews, profile, search, stats
src/locale/         messages.sr.xlf, messages.en.xlf
src/mocks/          mock data until phase 3
src/styles.css      Tailwind + design tokens (CSS variables)
server.ts           Angular SSR (Express) + Supabase server client
supabase/           migrations/, functions/, tests/, seed.sql
e2e/                Playwright
design/             HTML prototypes from phase 1 (not part of the build)
```

## Conventions

- **Components:** standalone, `ChangeDetectionStrategy.OnPush`, `input()`/`output()`/`model()`, `inject()`; control flow `@if/@for/@switch`. No NgModules.
- **State:** signals in services (`signal`, `computed`, `resource`/`httpResource`). No NgRx.
- **Feature folders** do not import each other; shared code goes to `shared/` or `core/`.
- **Routes:** lazy (`loadComponent`/`loadChildren`); protected routes via `CanActivateFn`. Guests see all public pages; a write action leads to sign-in.
- **Styles:** only Tailwind classes and the tokens from `styles.css`. Colours, spacing, radii and shadows only through CSS variables (light + dark mode from the start). Spacing on a 4 px grid.
- **Accessibility:** everything interactive works with the keyboard, visible focus, WCAG AA contrast, `prefers-reduced-motion` turns animations off.
- **Forms:** the Zod schema is the single source of validation (shared with Edge Functions where it makes sense).
- **Names:** files `kebab-case`, classes `PascalCase`, no `.component` suffix unless the Angular CLI generates it.

## i18n

- Languages `sr` (default) and `en`; the language is in the URL: `/sr/...`, `/en/...`.
- **Every** user-visible string goes through an `i18n` attribute or `$localize` with a meaningful ID (`@@home.hero.title`). No hard-coded text in templates.
- After changing strings: `ng extract-i18n` and fill in both `.xlf` files.

## Supabase and security

- **RLS is enabled on every table.** Reading profiles, collections, reviews and books is public (`anon`); writing only when `auth.uid() = user_id`. `books` is written only by an Edge Function (service role).
- Every policy change gets an SQL test in `supabase/tests/`.
- The schema changes **only** through migrations (`npx supabase migration new ...`), never by hand in the dashboard.
- Secrets (`service_role`, the Google Books key) never go into frontend code or git; every `.env*` file except `.env.example` is in `.gitignore`.

## Data model (MVP)

`profiles`, `books` (one canonical table, no split into work/edition), `user_books` (status `owned` | `wishlist`, `available_for_trade`), `reviews` (rating 1–5, one per user per book), `book_stats` view; from phase 10a `friendships`, `trade_requests`, `trade_contacts`. Details in PLAN.md.

## Commands

| Purpose | Command |
|---|---|
| Dev server (sr) | `npm start` → http://localhost:4200 (configuration `app` in `.claude/launch.json`) |
| Dev server (en) | `npm run start:en` |
| Lint / format | `npm run lint` · `npm run format:check` (`npm run format` fixes) |
| Typecheck | `npm run typecheck` |
| Unit tests (Vitest) | `npm test` = Angular tests + `npm run test:functions` (pure Edge Function modules on Node; `npm run test:watch` for Angular watch mode) |
| E2E (Playwright, SSR build) | `npm run build`, then `npm run e2e` (server on :4000, `/sr/` and `/en/`) |
| Build (sr + en) | `npm run build` → `dist/bookz/browser/{sr,en}` + `dist/bookz/server` |
| i18n | `npm run extract-i18n` → `src/locale/messages.sr.xlf`; translate by hand in `messages.en.xlf` |
| Local Supabase | `npx supabase start` / `npx supabase status` / `npx supabase db reset` (migrations + seed) / `npx supabase stop` (Studio: http://127.0.0.1:54323) |
| Edge Functions (local) | `npx supabase functions serve` (needs the local stack; `lookup-book` at http://127.0.0.1:54321/functions/v1/lookup-book, signed-in readers only). Optional secret: `GOOGLE_BOOKS_API_KEY` in `supabase/functions/.env` locally, `npx supabase secrets set` on cloud |
| Database tests (pgTAP) | `npx supabase test db` (files in `supabase/tests/`) · `npx supabase db lint` |
| Cloud Supabase (project `buildbookz`, linked) | The CLI targets the **local** stack by default; cloud needs `--remote`: `npx supabase migration list --remote` · `npx supabase db push --remote` · `npx supabase db query --remote --read-only "<sql>"` |
| Local accounts from the seed | `<username without dot and _>@example.test` (e.g. `boban@example.test`), the password is in `supabase/seed.sql`; local only |
| Supabase types | `npm run gen:types` (after every migration; writes `src/app/core/supabase/database.types.ts`) |
| Local email (Mailpit) | http://127.0.0.1:54324 (sign-up confirmation emails); run `npx supabase db reset` before `npx supabase test db` if e2e or manual tests added users |
| Design prototypes | `npx http-server design -p 4310 -c-1` → http://localhost:4310 (or configuration `design` in `.claude/launch.json`) |
| Link-preview image | `node scripts/make-og-image.mjs` (renders `scripts/og-image.html` to `public/og.png`) |
| Built app in the preview | `npm run build`, then configuration `ssr` in `.claude/launch.json` (http://localhost:4000/sr/, /en/) |
| Database backup | `npm run backup:db` (cloud, asks for the database password or reads `SUPABASE_DB_PASSWORD`) · `npm run backup:db -- --local`; writes `backups/<target>-<time>/{roles,schema,data}.sql` (in `.gitignore`), restore order in `scripts/backup-db.mjs` |
| Lighthouse | Runs in CI (`npx @lhci/cli@0.15.1 autorun`, `lighthouserc.json`). On this machine Lighthouse cannot launch Chrome itself; attach it to a Chromium that Playwright starts with `--remote-debugging-port` (Lighthouse's Node API with `port`) |

## Decisions

| Date | Decision |
|---|---|
| 2026-12-08 | The brand in the UI is **BuildBookz**; code/repo `bookz`. |
| 2026-12-08 | Data model: **one `books` table** (as in PLAN.md); work/edition/copy are not split in the MVP. |
| 2026-12-08 | Design (phase 1) as HTML prototypes in `design/`, not Figma. 2–3 directions, each with its own typography; the user chooses. |
| 2026-12-08 | Starting visual idea: "paper" minimalism, warm white background, a single orange accent colour (sketches in `Concept Idea/`). |
| 2026-12-08 | After reviewing A/B/C: the user likes B (precision) and A's information most, but all of them feel cluttered. Added direction **D (Koncept)**, as close to the sketches as possible; **every menu item is a separate single-purpose page** (profile = list of books + a few filters, friends = list + basic actions). Directions A–C stay in `design/` for comparison. |
| 2026-12-08 | After reviewing D: added direction **E (Koncept+)** = D + the user's assets (`bck.jpg` main surface background, `strip.png` book rows, `search.png` search box), greyer/whiter colours, sans-serif for book information, cover hover as in A, readers/friends as B's numbered list, new "Similar taste" page. |
| 2026-12-08 | After reviewing E: direction **F** = E + book rows glide right on hover (12 px, like the readers list), match percentage always visible on "Similar taste", embossed "BuildBookz" wordmark instead of "BB" on the home page, no cover previews on hover in reader/friend lists. |
| 2026-12-08 | **Direction F chosen** (`design/f-koncept/`) as the basis for the app; directions A–E are not deleted. |
| 2026-12-08 | GitHub repo **`BuildBookz`**, public. Only CLAUDE.md, PLAN.md, `.claude/launch.json` and the Angular app go into git; `design/`, `Concept Idea/`, `AssetsIdeas/`, `ProposedPlan*.md` stay local (`.gitignore`). |
| 2026-12-08 | Vercel is connected already in phase 2. Supabase is **local only** for now (Docker); the cloud project comes later, with a deploy that uses the real database. |
| 2026-12-08 | i18n: source language `sr-Latn` (subPath `sr`), translation `en`; the build produces both versions, the SSR server serves them at `/sr/` and `/en/`. The dev server runs one language (`start` / `start:en`). |
| 2026-12-08 | Icons: `@lucide/angular` (one directive per icon, e.g. `<svg lucideBookMarked>`). Markdown documents are not formatted by Prettier. |
| 2026-12-08 | Vercel: no framework preset (`vercel.json`); static files from `dist/bookz/browser`, everything else goes to `api/ssr.mjs` (Angular SSR Express handler, which also redirects `/` → `/sr` or `/en`). Preview links are behind Vercel sign-in. The `main` deploy is production. |
| 2026-12-09 | The schema (phase 3) follows PLAN.md, plus what the chosen design F uses: `profiles.city`, `books.slug` (URL key, e.g. `/sr/books/dune`), `user_books.read` ("Read" tab). `user_books` and `reviews` have the composite key `(user_id, book_id)`. `friendships` stays for phase 10. |
| 2026-12-09 | `profiles.username` is empty until the user chooses one; the trigger takes it from sign-up metadata when it is valid and free. Format: `^[a-z0-9._]{3,30}$`. |
| 2026-12-09 | Search: `search_vector` (title A, authors B, ISBN/publisher C) without diacritics (`immutable_unaccent`) + trigram indexes for title and username. `book_stats` is a plain view with `security_invoker`. |
| 2026-12-09 | Privileges: besides RLS, client roles only have the column-level GRANTs they need (e.g. they cannot change `id`, `created_at`); `books` is read-only for clients. |
| 2026-12-09 | CLAUDE.md and PLAN.md were translated to English. The frozen Serbian versions are kept locally as `CLAUDE.sr.md` and `PLAN.sr.md` (in `.gitignore`, not updated anymore). |
| 2026-12-09 | Auth runs on the SSR server: `@supabase/ssr` keeps the session in cookies; `server.ts` checks it (`auth.getClaims()`) and passes config + user to Angular through the request context and TransferState. Every page renders per request (`RenderMode.Server`, `Cache-Control: private, no-store`). Without `SUPABASE_URL` / `SUPABASE_PUBLISHABLE_KEY` the app still runs, without a database. |
| 2026-12-09 | Sign-up needs email confirmation (PKCE link → `/auth/callback` on the Express server → back to the language home). Google OAuth comes later. Sign-up chooses the username; a reader without one is sent to `/welcome`. |
| 2026-12-09 | Avatars live in the public Storage bucket `avatars` (`<user id>/<file>`, 1 MiB, images only); the browser resizes them to a 256 px WebP. Only avatar URLs from our own Storage are shown. `handle_new_user` no longer uses the email prefix as the display name. |
| 2026-12-09 | UI: our components use the `bb-` selector prefix. Shared visual classes (`.bb-btn`, `.bb-field`, `.bb-menu`, …) are in `@layer components` in `styles.css`; component-specific CSS files are allowed next to Tailwind where utility classes would be unreadable. Images from `AssetsIdeas/` used by the app live in `src/assets/img/` (so they are public on the site). |
| 2026-12-09 | Angular's `sr-Latn` locale data has no plural rules; `core/i18n/locale-data.ts` registers the `sr` rules for it. Initial bundle budget warning raised to 800 kB (Angular + CDK + Supabase client). |
| 2026-12-09 | Cloud Supabase project `buildbookz` (eu-central-1) is the production database. Vercel Production **and** Preview use it (`SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, both "config", not secret), so previews write real data until a staging project exists (planned for phase 9 or earlier). Auth: Site URL `https://buildbookz.vercel.app`, redirect URLs for production and `buildbookz-*.vercel.app` previews, email confirmation on, passwords ≥ 8. |
| 2026-12-09 | Production gets **no seed**: the seed's passwords are in the public repo. Books arrive through `lookup-book` (phase 5); every reader signs up. Supabase's built-in email sender has strict limits; a custom SMTP provider comes before real users. |
| 2026-12-09 | **Production data is never edited by hand** (lesson: deleting `profiles` rows left accounts without profiles). Data fixes go through migrations; test accounts are removed in Authentication → Users (the profile follows by cascade). Repeated sign-up testing happens locally with Mailpit. A migration a preview needs may be pushed (`db push --remote`) before its PR is merged. |
| 2026-12-09 | The browser build output contains **no HTML**: `scripts/remove-csr-index.mjs` deletes `index.csr.html` after `ng build` and fails the build if any `.html` remains, because Vercel serves static files before the SSR function (it served `index.csr.html` for `/sr/`, skipping the session). |
| 2026-12-10 | Phase 5 scope: Edge Function `lookup-book`, book page `/books/:slug`, catalogue `/books` (genre tabs, most owned first), "My library" `/library` (tabs, filter, sort) and a single-purpose page `/books/add`. Ratings/reviews stay for phase 6, global search for phase 7. **No manual book entry** for now (catalogue quality); it may come later with moderation. |
| 2026-12-10 | `lookup-book` (Deno, `supabase/functions/lookup-book/`): only signed-in readers (`auth.getClaims` on the bearer token; gateway `verify_jwt` off because it does not understand the new API keys). `search` asks Open Library, then Google Books only when `GOOGLE_BOOKS_API_KEY` is set (without a key Google answers 429). `import` re-fetches the chosen record server-side (never trusts client data), returns an existing row by `(external_source, external_id)` or ISBN (the catalogue is the cache), and writes with the service role. Only Open Library edition/work ids and Google volume ids pass validation. Pure modules are tested with Vitest on Node (`vitest.functions.config.mts`). |
| 2026-12-10 | Genres are a **fixed, general list of 21 ids** (`public.book_genres()`, `src/app/core/books/genre-ids.ts`, `lookup-book/genres.ts`; a test keeps them equal), at most 3 per book, translated in the app: fiction, classics, science_fiction, fantasy, crime (mystery + thriller), horror, romance, adventure, historical_fiction, drama, poetry, humor, children, young_adult, non_fiction, history, biography, philosophy, science, psychology, self_help. **Sub-genres get no id of their own** and map onto their parent (dystopia, time travel, space opera → science_fiction). `fiction` and `non_fiction` are fallbacks, dropped when a more specific genre was found; `young_adult` wins over `children`; `history` is dropped on novels (Open Library tags historical novels "History"). `lookup-book` maps Open Library subjects / Google categories onto them. Seed genres were mapped to the ids. |
| 2026-12-10 | Book slugs: transliterated title (Serbian Latin and Cyrillic), then `-surname`, then numbered; `add`, `new`, `search` are reserved. Covers are hotlinked over https only (Open Library cover-id URLs, Google thumbnails), enforced by a check constraint. New views `book_cards` (list entries with counts) and `genre_counts`, both `security_invoker`, read-only for clients. |
| 2026-12-10 | The cloud project gives API roles (`anon`, `authenticated`, **`service_role`**) no table privileges on tables migrations create; the local stack gave all (lesson: `lookup-book` failed on cloud with "permission denied for table books"). **Every migration grants explicitly, also to `service_role`** (today only `select, insert` on `books`). Local default privileges were made as strict as cloud (`service_role_grants` migration), so a missing grant fails locally too. Function logs on cloud: `npx supabase logs --remote --service functions`. |
| 2026-12-10 | The question journal rules moved from the global `~/.claude/CLAUDE.md` into `CLAUDE.local.md` (personal, not committed), so they apply to this project only. |
| 2026-12-11 | The main surface (`.bb-paper`) no longer uses the photo `bck.webp`: the two loose sheets in its top right corner are drawn with CSS gradients only (conic gradients for the sheets and their shadows, tokens `--bb-fold-*` for light and dark mode), copying the photo's geometry. The paper texture was dropped. Prototype for comparison: `design/paper-corner/`. |
| 2026-12-11 | The paper strip under each book row (`book-row.css`) is drawn with CSS instead of `strip.png`: gradients for the body and the arrow (so `drop-shadow` follows its outline), tokens `--bb-strip`, `--bb-strip-edge`, `--bb-strip-shadow` for light and dark mode. `strip.png` was removed. Prototype for comparison: `design/paper-strip/`. |
| 2026-12-11 | The search box (`.bb-search`) is drawn with CSS instead of `search.png`, in light **and** dark mode (dark mode used to show a plain box): the strip with a 45° cut on `::before`, the lifted corner as a masked conic gradient on `::after`, the Lucide icon instead of the icon in the photo, the focus line as the input's background. Tokens `--bb-search-paper`, `--bb-flap-*`. `search.png` was removed; `src/assets/img/` is empty. Prototype: `design/paper-search/`. The corner, strip and search box changes are in PR #8 (`ui-css-paper`). |
| 2026-12-11 | Phase 6 (reviews and ratings): **any signed-in reader rates any book** (no shelf needed); rating does **not** mark a book as read. On the book page the stars ("Your rating") save at once; the text is written in a dialog (`features/books/review-dialog.ts`) that also deletes the rating and text. The editable stars are `bb-rating-input` (WAI-ARIA radio group: arrows, Home/End; also a Reactive Forms control); empty stars use `--bb-star-empty` (3:1 contrast). A rating without text has `body` **null**, never blank (constraint `reviews_body_not_blank`); the book page's "Reviews" tab and the profile list only written reviews (the reader's own first on the book page), every rating counts in the average. |
| 2026-12-11 | Hydration needs **`withI18nSupport()`** in `provideClientHydration` (`app.config.ts`): without it Angular marks every component with i18n text `ngSkipHydration`, so only `app-root` was hydrated and the shell and pages were rendered again in the browser (input before that was lost). E2E tests open pages with a plain `page.goto`. Known limit: event replay runs after hydration's first update pass, so text typed in the few milliseconds before a page has hydrated is reset (clicks are replayed). |
| 2026-12-12 | Phase 7 scope: global search `/search` (books by title, author or ISBN through `book_cards.search_vector`; readers by name, username or city), readers `/people` (filter, "From my city" tab for a signed-in reader with a city, the reader left out), **"Similar taste" `/similar` moved here from phase 10**, statistics `/stats` as a new menu item after "Similar taste" (totals; tabs most owned, best rated with at least 2 ratings, most wanted, genres). "Who owns it" stays a tab on the book page. |
| 2026-12-12 | **Every list that can grow is paged** with "Show more" (`bb-load-more`) on `pagedResource` (`core/data/paged.ts`): one request per page (`.range(offset, offset + limit)`, the extra row says another page exists), the server renders the first page, new parameters start over. Sizes: catalogue 48, library and profile 30, readers, similar, owners, reviews and statistics 20, search 10, "Add a book" 8 from the catalogue and 10 per Open Library page (at most 10 pages). The library's tabs, filter and sorting now run in the database (`shelf_entries`). The genre list (at most 21) is not paged; friends get paging in phase 10. |
| 2026-12-12 | Discovery data: views `shelf_entries` (shelf rows with the owner's rating), `reader_cards` (readers with a username, their counts, `search_text` = username + name + city without accents with a trigram index, `city_key`), `site_totals`; `book_cards` gained `isbn13` and `search_vector`. `similar_readers()` (signed-in readers only): shared shelf books (any status), match = 100 × shared/(shared+3) × (0.6 × shared/smaller shelf + 0.4 × (1 − average rating difference/4)), without co-rated books the shelf part alone. `lookup-book` search takes `page` (1–10) and returns `hasMore`; Google Books only fills the first page. |
| 2026-12-12 | Search and filter fields use the `bbValue` directive (`shared/forms/input-value.ts`) instead of `[value]`: text typed before hydration is kept and handed to the component. A form submitted before hydration still reloads the page (e.g. sign-in), so e2e tests that type right after loading a page use `openHydrated()` (waits until Angular removed the `ngh` markers). E2E tests that sign in must not use `ana.cita`: `auth.spec` signs her out everywhere. |
| 2026-12-13 | Phase 8 scope (user's choices): full SEO, skeleton rows while lists load, axe in e2e plus Lighthouse, and a review of every page. Translations and the language switcher already existed; they were checked, not rebuilt. |
| 2026-12-13 | SEO: `core/seo/seo.ts`. `SeoTitleStrategy` (the router's `TitleStrategy`) sets title, description, Open Graph, `twitter:card`, canonical and `hreflang` sr/en/x-default on every navigation, from route `title` plus `data.description` / `data.noindex`; the book and profile pages call `Seo.set` with their own title, description and image (cover, avatar). Addresses use the request's origin; the home page is `/sr/`. **noindex** (and no canonical): sign-in, sign-up, welcome, my profile, add a book, library, similar taste, search, friends, 404. The default preview image `public/og.png` (1200×630) is rendered from `scripts/og-image.html` by `node scripts/make-og-image.mjs`. `server.ts` serves `/robots.txt` and `/sitemap.xml` (`core/seo/sitemap.ts`: fixed pages, every book, every reader with a username, both languages with `xhtml:link` alternates, at most 25 000 entries, cached 1 h). |
| 2026-12-13 | Loading: `bb-skeleton` (kinds book, cover, reader, text; shimmer off with reduced motion) shows while a list's first page loads (`PagedList.pending`) and under "Show more" while the next page loads (`loadingMore`); the "Show more" button stays focusable (`aria-disabled`). A list waiting for new parameters keeps its rows and fades (`.bb-busy[aria-busy=true]`). **Skeletons never show during hydration** (`core/data/settled.ts`, `AppSettled`: true once the app is stable in the browser): a loading branch chosen while the browser reloads the server's data replaced the server-rendered page, made it flash and lost clicks made before hydration (the book page's tab click failed in about 5 % of e2e runs). |
| 2026-12-13 | Accessibility: `e2e/a11y.spec.ts` runs axe (WCAG 2.0/2.1 A and AA) on every public page and the signed-in pages, light and dark theme, desktop and mobile. Fixes: tab **links** use `aria-current="page"` (not `aria-selected`); real tabs (`role="tab"`) get arrow keys, Home/End and a roving tabindex (`shared/ui/tab-list.ts`, `bbTabList`); filled buttons use `--bb-accent-fill` (light #c0521b, 4.7:1 with white; dark keeps the accent); the account button's name starts with its visible text. Lighthouse could not run locally (it cannot start or attach to Chrome on this machine); its accessibility part is the same axe engine. |
| 2026-12-13 | Covers: the drawn cover is always rendered and the image lies over it, so a slow, failed or 1×1 "no cover" image never leaves an empty box; lists use Open Library's medium image (`-M`), the book page the large one. Short tab lists wrap on narrow screens; the catalogue's genre tabs scroll sideways with a fade (`.bb-tabs-scroll`). `.claude/launch.json` has an `ssr` configuration (the built app on :4000, both languages). |
| 2026-12-13 | Behind Vercel's proxy Angular's own request URL is **http**, so canonical, `og:url` and `hreflang` said http in production (lesson from PR #12). `server.ts` works the origin out from `x-forwarded-proto` / `x-forwarded-host` (`originOf`) and passes it to Angular as `AppRequestContext.origin`; `Seo` uses it on the server, `location.origin` in the browser. An e2e test sends `x-forwarded-proto: https`. |
| 2026-12-14 | Phase 9 started on `phase-9-testing-security-deploy`. `e2e/journey.spec.ts` walks the whole MVP path: sign up, confirm, add a book through "Add a book", rate it, then a guest finds the reader, the book on their profile and among its owners, and rating sends the guest to sign-in. |
| 2026-12-14 | Security headers on the SSR server (`core/security/headers.ts`): every response gets HSTS, `nosniff`, `X-Frame-Options: DENY`, Referrer-Policy, Permissions-Policy, COOP; `x-powered-by` is off; errors return a plain 500 without details. Pages get a **Content-Security-Policy** with a fresh nonce per response: `server.ts` puts it in the request context, `app.config.server.ts` provides it as `CSP_NONCE`, and `App` writes it as `ngCspNonce` (the SSR critical CSS inliner reads it there). Inline scripts that are the same on every page (theme script in `index.html`, Angular's event replay contract, the CSS loader) are allowed by **sha256 hash**; unit tests compare the first two with their sources and `e2e/security.spec.ts` fails on any CSP violation, so an Angular update that changes them fails CI, not the site. Styles keep `'unsafe-inline'` (Angular adds `<style>` at run time). `safeRedirectPath` refuses control characters. |
| 2026-12-14 | Backups: `scripts/backup-db.mjs` (`npm run backup:db`) dumps roles, schema and data with `supabase db dump`; `data.sql` includes `auth.users` (emails, password hashes), so `backups/` is ignored by git and stays on this machine. A restore of a local dump into a simulated empty Supabase database brought back every row. |
| 2026-12-14 | Lighthouse runs in CI after e2e (`lighthouserc.json`: home, catalogue, a book, statistics, a profile; desktop preset): accessibility, SEO and best practices must be ≥ 0.9, performance only warns below 0.8; reports are a CI artifact (never uploaded to a public server). Local run on 2026-12-14 (attached to Playwright's Chromium): accessibility, best practices and SEO 100 on all five pages, performance 90–98. `typescript-eslint` raised to 8.75.0 (`npm audit` is clean). |
| 2026-12-14 | Zod runs **jitless** (`z.config({ jitless: true })` in `core/validation/schemas.ts`): otherwise it probes `new Function` on first use, which the CSP blocks (caught, but reported; Lighthouse marked it). The CSP e2e test now also reads the page's own `securitypolicyviolation` events, because a caught violation logs nothing to the console. |
| 2026-12-14 | Phase 9 scope decided by the user: the site is for a few friends, so **no Sentry and no staging project** (Vercel Preview keeps using the production database; test locally, do not click write actions on preview links). **Email confirmation stays on with Supabase's built-in sender**: custom SMTP is off, yet production delivered confirmations to addresses outside the organization (5 sign-ups on 9–10 Dec), although Supabase's docs say the built-in sender only delivers to team members (about 2 emails an hour). Checked with the friend on 2026-12-14: her confirmation came from Supabase Auth (the built-in sender). If that stops working, the fallback is Gmail SMTP with an app password (dashboard only, no code change). |
| 2026-12-14 | Unscheduled ideas live in PLAN.md, "Possible improvements": catalogue without books nobody keeps, one book instead of several editions, covers that fade in, an easier way to delete a rating, plus Claude's observations (email, Supabase pause, backups, CSP hashes). They are done only when the user asks; not chosen: English as the default language, renaming `bookz`. |
| 2026-12-14 | Phase 10 is split (user's choice): **10a** = friends, trade requests and recommendations on one branch (`phase-10a-friends-trades-recommendations`); **10b** = messages (Realtime) afterwards. Friends: any signed-in reader asks any reader; a friendship only puts them on the Friends list (shelves and reviews stay public). Trades: any signed-in reader asks for a book its owner offers for trade, optionally offering one of their own trade books and a note; after the owner accepts, both see the other's **trade contact** (free text in "Edit profile"). Recommendations: tab "Books for you" on `/similar`. |
| 2026-12-14 | Social data (migration `social`): `friendships` (one row per pair, readable only by the two readers, insert as yourself with status always `pending`, only the addressee accepts, either side deletes; **no `blocked` status**, declining or unfriending deletes the row), `trade_requests` (insert only for a book the owner has `owned` + `available_for_trade`, the offered book must be the requester's own trade book; owner `pending → accepted/declined`, requester `pending → cancelled`, enforced by RLS on both USING and WITH CHECK; never deleted), `trade_contacts` (own row, plus readable by partners of an **accepted** request; separate because every `profiles` column is public). Read through `my_connections()` (relation `friend`/`incoming`/`sent`, shared books), view `trade_cards` (the other side's contact via the RLS-filtered join) and `recommended_books()` (the 20 best `similar_readers()`, books they rated 4–5, score = Σ match × (rating − 3), minus anything on the reader's shelf or rated by them). None of it is readable by `anon` or granted to `service_role`. |
| 2026-12-14 | UI for 10a: `/friends` and `/trades` (requireAuth, noindex, every list paged 20), `bb-friend-button` (Connect → Request sent → Accept → Friend ✓, the reader's name in the accessible name) on profiles, `/people` and `/similar`; menu item "Razmene" after "Prijatelji"; badges with the number of incoming friend and trade requests (`core/social/badges.ts`, a resource reloaded after every navigation and action; live updates come with Realtime). A reader row with buttons is `li.bb-index-row` (link and `.bb-index-actions` side by side, a button never inside a link). Relations for a list come from `relationLookup()` (only readers not yet known are asked for). The "coming soon" placeholder was removed. |

## Phase status

- [x] Phase 0 — CLAUDE.md (approved 2026-12-08)
- [x] Phase 1 — Design: direction **F** chosen (`design/f-koncept/`), approved 2026-12-08; A–E stay in `design/` for comparison
- [x] Phase 2 — Setup (PR #1, merged 2026-12-08; production: https://buildbookz.vercel.app)
- [x] Phase 3 — Database and security: migrations, RLS, seed, pgTAP tests (PR #2, merged and approved 2026-12-09; no production database yet)
- [x] Phase 4 — Auth, SSR session, profile, avatars (PR #4, merged 2026-12-09); production fixes and the cloud database in PR #5; checked by the user on the preview 2026-12-09
- [x] Phase 5 — Catalogue and collection: `lookup-book`, catalogue, book page, library, "Add a book" (PR #7, approved 2026-12-10)
- [x] Phase 6 — Reviews and ratings: rating input, review dialog, written reviews on the book page (PR #9, approved 2026-12-11)
- [x] Phase 7 — Search and discovery: search, readers, similar taste, statistics, paging everywhere (PR #11, approved 2026-12-13)
- [x] Phase 8 — UI polish, i18n and accessibility: SEO, skeletons, axe checks, page review (PR #12, approved 2026-12-13)
- [x] Phase 9 — Testing, security, deploy: journey e2e, security headers and CSP, backup script, Lighthouse CI (PR #14, merged 2026-12-14; production checked as a guest by Claude and signed in by the user)
- [x] Phase 10a — Friends, trade requests, recommendations (PR #19, approved 2026-12-14; migration `social` pushed to the cloud database the same day)
- [ ] Phase 10b — Messages (Realtime), see PLAN.md
