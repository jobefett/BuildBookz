# CLAUDE.md — BuildBookz

Javni sajt na kom korisnik vodi kolekciju fizičkih knjiga, ocenjuje ih i piše recenzije, pretražuje knjige i druge čitaoce ("ko poseduje X", sličan ukus). Gost može sve da čita; za pisanje mora prijava.

- **Brend u UI-ju:** `BuildBookz`. GitHub repo: `jobefett/BuildBookz` (javni). Folder i Angular projekat: `bookz`.
- **Izvor istine za plan:** [PLAN.md](PLAN.md) (faze, stack, model). Idejni dokument: [Concept Idea/plan_platforme_knjige.md](Concept%20Idea/plan_platforme_knjige.md). Vizuelne skice: `Concept Idea/`, `AssetsIdeas/`.
- Ovaj fajl se ažurira čim se donese odluka (sekcija "Odluke").

## Način rada (obavezno)

1. Radi se **faza po faza** po PLAN.md. Na kraju svake faze: sam testiraj rezultat, pa **traži odobrenje korisnika** pre sledeće faze.
2. Pitaj za sve što nije jasno ili nije odlučeno; ne pretpostavljaj ćutke.
3. Komunikacija sa korisnikom je na **srpskom** (latinica). Kod, identifikatori, commit poruke i komentari na **engleskom**.
4. **Nema produkcije:** svi korisnici, knjige, recenzije su mock podaci (`src/mocks/` dok ne postoji Supabase; posle toga `supabase/seed.sql`). Mock i seed moraju imati iste ID-jeve i oblik kao pravi model.
5. Jedna grana po fazi (`phase-N-kratak-opis`), PR ka `main`. Commit tek kad korisnik odobri.
6. Pre završetka faze: lint + typecheck + testovi + build moraju biti zeleni; za UI promene proveri u browseru.

## Stack

Angular (najnovija stabilna, trenutno 22.x) — standalone komponente, signali, zoneless, SSR · TypeScript strict · Tailwind CSS v4 + sopstvene UI komponente · Angular CDK (dialog, menu, overlay, a11y) · `@lucide/angular` (stari `lucide-angular` ne podržava Angular 22) · typed Reactive Forms + Zod · `@angular/localize` (sr, en) · Supabase (Postgres, Auth, Storage, RLS, Edge Functions) · Open Library (primarno) + Google Books (fallback) · Vitest + Playwright · angular-eslint + Prettier + Husky/lint-staged · GitHub Actions · Vercel Hobby.

Okruženje: Node 24, npm 12, Docker (za lokalni Supabase), `gh`. Supabase CLI nije instaliran globalno: koristi `npx supabase`.

## Struktura

```
src/app/core/       auth, supabase klijent, guard-ovi, interceptor, error handler
src/app/shared/     UI komponente (button, input, card, rating, dialog, toast), pipe-ovi, direktive
src/app/features/   home, auth, books, library, reviews, profile, search, stats
src/locale/         messages.sr.xlf, messages.en.xlf
src/mocks/          mock podaci do faze 3
src/styles.css      Tailwind + design tokeni (CSS varijable)
server.ts           Angular SSR (Express) + Supabase server klijent
supabase/           migrations/, functions/, tests/, seed.sql
e2e/                Playwright
design/             HTML prototipovi iz faze 1 (nisu deo build-a)
```

## Konvencije

- **Komponente:** standalone, `ChangeDetectionStrategy.OnPush`, `input()`/`output()`/`model()`, `inject()`; kontrolni tok `@if/@for/@switch`. Bez NgModule-a.
- **Stanje:** signali u servisima (`signal`, `computed`, `resource`/`httpResource`). Bez NgRx-a.
- **Feature folderi** ne uvoze jedan drugog; zajedničko ide u `shared/` ili `core/`.
- **Rute:** lazy (`loadComponent`/`loadChildren`); zaštićene rute kroz `CanActivateFn`. Gost vidi sve javne stranice; akcija pisanja vodi na prijavu.
- **Stilovi:** samo Tailwind klase i tokeni iz `styles.css`. Boje, razmaci, radijusi, senke isključivo kroz CSS varijable (light + dark mode od početka). Razmaci na 4 px mreži.
- **Pristupačnost:** sve interaktivno radi tastaturom, vidljiv fokus, WCAG AA kontrast, `prefers-reduced-motion` gasi animacije.
- **Forme:** Zod šema je jedini izvor validacije (deli se sa Edge Functions gde ima smisla).
- **Imena:** fajlovi `kebab-case`, klase `PascalCase`, bez sufiksa `.component` ako ga Angular CLI ne generiše.

## i18n

- Jezici `sr` (podrazumevani) i `en`; jezik je u URL-u: `/sr/...`, `/en/...`.
- **Svaki** string vidljiv korisniku ide kroz `i18n` atribut ili `$localize` sa smislenim ID-jem (`@@home.hero.title`). Nema hardkodovanog teksta u šablonima.
- Posle promene stringova: `ng extract-i18n` i popuniti oba `.xlf` fajla.

## Supabase i bezbednost

- **RLS uključen na svakoj tabeli.** Čitanje profila, kolekcija, recenzija i knjiga je javno (`anon`); pisanje samo kad je `auth.uid() = user_id`. `books` piše samo Edge Function (service role).
- Svaka promena politike dobija SQL test u `supabase/tests/`.
- Šema se menja **samo** kroz migracije (`npx supabase migration new ...`), nikad ručno u dashboard-u.
- Tajne (`service_role`, Google Books ključ) nikad u frontend kodu ni u git-u; `.env.local` je u `.gitignore`.

## Model podataka (MVP)

`profiles`, `books` (jedna kanonska tabela, bez razdvajanja delo/izdanje), `user_books` (status `owned` | `wishlist`, `available_for_trade`), `reviews` (ocena 1–5, jedna po korisniku po knjizi), `book_stats` pogled; `friendships` u fazi 10. Detalji u PLAN.md.

## Komande

| Svrha | Komanda |
|---|---|
| Dev server (sr) | `npm start` → http://localhost:4200 (konfiguracija `app` u `.claude/launch.json`) |
| Dev server (en) | `npm run start:en` |
| Lint / format | `npm run lint` · `npm run format:check` (`npm run format` popravlja) |
| Typecheck | `npm run typecheck` |
| Unit testovi (Vitest) | `npm test` (`npm run test:watch` za watch) |
| E2E (Playwright, SSR build) | `npm run build` pa `npm run e2e` (server na :4000, `/sr/` i `/en/`) |
| Build (sr + en) | `npm run build` → `dist/bookz/browser/{sr,en}` + `dist/bookz/server` |
| i18n | `npm run extract-i18n` → `src/locale/messages.sr.xlf`; prevod ručno u `messages.en.xlf` |
| Lokalni Supabase | `npx supabase start` / `npx supabase status` / `npx supabase db reset` (migracije + seed) / `npx supabase stop` (Studio: http://127.0.0.1:54323) |
| Testovi baze (pgTAP) | `npx supabase test db` (fajlovi u `supabase/tests/`) · `npx supabase db lint` |
| Lokalni nalozi iz seed-a | `<username bez tačke i _>@example.test` (npr. `boban@example.test`), lozinka je zapisana u `supabase/seed.sql`; samo lokalno |
| Prototipovi dizajna | `npx http-server design -p 4310 -c-1` → http://localhost:4310 (ili konfiguracija `design` u `.claude/launch.json`) |

## Odluke

| Datum | Odluka |
|---|---|
| 2026-12-08 | Brend u UI-ju je **BuildBookz**; kod/repo `bookz`. |
| 2026-12-08 | Model podataka: **jedna tabela `books`** (kao PLAN.md); delo/izdanje/primerak se ne razdvaja u MVP-u. |
| 2026-12-08 | Dizajn (faza 1) kao HTML prototipovi u `design/`, ne Figma. 2–3 pravca, svaki sa svojom tipografijom; korisnik bira. |
| 2026-12-08 | Polazna vizuelna ideja: "papirni" minimalizam, topla bela pozadina, jedna narandžasta akcentna boja (skice u `Concept Idea/`). |
| 2026-12-08 | Posle pregleda A/B/C: korisniku se najviše sviđa B (preciznost) i informacije iz A, ali su svi pretrpani. Dodat pravac **D (Koncept)**, što bliži skicama; **svaka stavka menija je posebna stranica sa jednom namenom** (profil = spisak knjiga + malo filtera, prijatelji = spisak + osnovne akcije). Pravci A–C ostaju u `design/` za poređenje. |
| 2026-12-08 | Posle pregleda D: dodat pravac **E (Koncept+)** = D + korisnikovi asseti (`bck.jpg` pozadina glavne površine, `strip.png` redovi knjiga, `search.png` pretraga), sivkastije/belje boje, sans-serif za informacije o knjigama, hover korica kao u A, čitaoci/prijatelji kao numerisana lista iz B, nova stranica „Sličan ukus“. |
| 2026-12-08 | Posle pregleda E: pravac **F** = E + redovi knjiga klize udesno na hover (12 px, kao lista čitalaca), procenat poklapanja uvek vidljiv na „Sličan ukus“, utisnuti natpis „BuildBookz“ umesto „BB“ na početnoj, bez korica na hover u listama čitalaca/prijatelja. |
| 2026-12-08 | **Izabran pravac F** (`design/f-koncept/`) kao osnova za aplikaciju; pravci A–E se ne brišu. |
| 2026-12-08 | GitHub repo **`BuildBookz`**, javni. U git idu samo CLAUDE.md, PLAN.md, `.claude/launch.json` i Angular aplikacija; `design/`, `Concept Idea/`, `AssetsIdeas/`, `ProposedPlan*.md` ostaju lokalno (`.gitignore`). |
| 2026-12-08 | Vercel se povezuje već u fazi 2. Supabase je zasad **samo lokalni** (Docker); cloud projekat kasnije, uz deploy sa pravom bazom. |
| 2026-12-08 | i18n: izvorni jezik `sr-Latn` (subPath `sr`), prevod `en`; build pravi obe verzije, SSR server ih služi na `/sr/` i `/en/`. Dev server radi jedan jezik (`start` / `start:en`). |
| 2026-12-08 | Ikone: `@lucide/angular` (direktiva po ikoni, npr. `<svg lucideBookMarked>`). Markdown dokumenti nisu pod Prettier-om. |
| 2026-12-08 | Vercel: bez framework preset-a (`vercel.json`); statika iz `dist/bookz/browser`, sve ostalo ide na `api/ssr.mjs` (Angular SSR Express handler, radi i preusmeravanje `/` → `/sr` ili `/en`). Preview linkovi su iza Vercel prijave. `main` deploy je production. |
| 2026-12-09 | Šema (faza 3) prati PLAN.md, plus ono što izabrani dizajn F koristi: `profiles.city`, `books.slug` (URL ključ, npr. `/sr/books/dune`), `user_books.read` (tab „Pročitano“). `user_books` i `reviews` imaju složeni ključ `(user_id, book_id)`. `friendships` ostaje za fazu 10. |
| 2026-12-09 | `profiles.username` je prazan dok ga korisnik ne izabere; trigger ga uzima iz sign-up metapodataka ako je ispravan i slobodan. Format: `^[a-z0-9._]{3,30}$`. |
| 2026-12-09 | Pretraga: `search_vector` (naslov A, autori B, ISBN/izdavač C) bez kvačica (`immutable_unaccent`) + trigram indeksi za naslov i username. `book_stats` je običan pogled sa `security_invoker`. |
| 2026-12-09 | Prava: pored RLS-a, klijentske uloge imaju samo potrebne GRANT-ove po kolonama (npr. ne mogu da menjaju `id`, `created_at`); `books` je za klijente samo za čitanje. |

## Status faza

- [x] Faza 0 — CLAUDE.md (odobreno 2026-12-08)
- [x] Faza 1 — Dizajn: izabran pravac **F** (`design/f-koncept/`), odobreno 2026-12-08; A–E ostaju u `design/` za poređenje
- [x] Faza 2 — Setup (PR #1, merge-ovan 2026-12-08; production: https://buildbookz.vercel.app)
- [x] Faza 3 — Baza i bezbednost: migracije, RLS, seed, pgTAP testovi — čeka odobrenje
- [ ] Faze 4–10 — vidi PLAN.md
