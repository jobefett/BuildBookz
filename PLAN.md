# Bookz — plan izrade sajta za kolekciju knjiga (Angular verzija)

## Context

Projekat `D:\Practice\Claude Code Projects\Bookz` je prazan (nema koda, nije git repozitorijum). Cilj: minimalistički, pedantno urađen javni sajt na kom korisnik vodi sopstvenu kolekciju knjiga, piše recenzije i ocene, pretražuje knjige i druge korisnike (da nađe ko poseduje neku knjigu ili ima sličan ukus). Neulogovani posetilac može da pregleda sajt, pretražuje, vidi statistiku i ocene, ali bez interakcije (dodavanje, ocenjivanje, slanje zahteva) dok se ne prijavi. Funkcionalnosti kao što su prijatelji i razmena dolaze kasnije, pa arhitektura mora da ih podnese od početka.

**Odluka:** frontend je **Angular** (umesto React/Next). Backend i baza ostaju **Supabase**.

## Potvrđeni zahtevi
- **Jezik:** srpski i engleski, od početka (i18n).
- **Ocene:** 1–5 zvezdica.
- **Dostupnost:** javan sajt, registracija otvorena.
- **Iskustvo:** iskusan developer, plan je sažet, bez objašnjavanja osnova.

## Preporučeni stack

| Sloj | Izbor | Zašto |
|---|---|---|
| Framework | **Angular** (najnovija stabilna verzija, standalone komponente, signali, zoneless gde je podržano) + **Angular SSR** | Sve ugrađeno (router, forme, HTTP, i18n); SSR za SEO javnih stranica |
| Jezik | **TypeScript strict** | Sigurnost tipova |
| Stilovi | **Tailwind CSS v4** + sopstvene UI komponente | Minimalan, pedantan izgled bez tuđeg "Material" stila |
| Pristupačnost (a11y) | **Angular CDK** (dialog, menu, overlay, focus trap) | Zvanični, besplatan, a11y primitivi; komponente gradimo nad njim |
| Tipografija / ikone | Geist ili Inter; Lucide ikone (`lucide-angular`) | Čist, neutralan izgled |
| Forme | **Reactive Forms** (typed) + **Zod** validacija | Ista šema na klijentu i serveru |
| Stanje / podaci | Servisi + **signali**; keširanje u servisu | Bez dodatnih biblioteka; dovoljno za ovaj obim |
| i18n | **`@angular/localize`** (zvanični), jezik u URL-u: `/sr/...`, `/en/...` | Svaki jezik ima svoj build; SSR i SEO rade za oba jezika |
| Baza + auth + storage | **Supabase** (PostgreSQL, Auth, Storage, RLS) | Relaciona baza za "ko poseduje X" i "sličan ukus"; RLS pravila u bazi |
| Server-side logika | **Supabase Edge Functions** (Deno) | Pozivi ka Google Books ključu i keširanje, bez izlaganja ključa u browseru |
| Metapodaci o knjigama | **Open Library API** (primarno, bez ključa), **Google Books API** (fallback) | Naslov, autor, izdavač, godina, korice po ISBN-u |
| Pretraga | PostgreSQL `tsvector` + `pg_trgm` | Dovoljno za ovaj obim, bez dodatnog servisa |
| Testovi | **Vitest** (unit, ili default Angular test runner ako je Vitest ugrađen u tvoju verziju), **Playwright** (e2e) | Brzo i pouzdano |
| Kvalitet koda | **angular-eslint**, Prettier, Husky + lint-staged, Commitlint (opciono) | Dosledan kod kroz Claude Code sesije |
| Git / CI | GitHub + GitHub Actions (lint, typecheck, test, build, e2e) | Standard; PR-ovi dobijaju preview |
| Hosting | **Vercel Hobby** (Angular preset, SSR, preview po PR-u) | Najmanje podešavanja; Hobby je nekomercijalan |
| Greške / analitika | Sentry (free) + Vercel Analytics (free) | Greške bez dodatne infrastrukture |

**Alternative:** Cloudflare Pages (hosting, ima Angular SSR podršku); Neon umesto Supabase baze (ali tada auth i storage moraju drugde).

### Rizici Angular + Supabase kombinacije (rešavaju se u fazi 4 spike-om)
- **Supabase auth na serveru (SSR):** nema zvaničnog `@supabase/ssr` helpera za Angular. Plan: koristiti `@supabase/ssr` (framework-agnostic `createServerClient` sa `getAll`/`setAll` kolačićima), a u Angular SSR server (Express) proslediti zahtev/odgovor kroz `REQUEST` i `RESPONSE_INIT` tokene. Ako spike ne uspe, fallback: auth samo na klijentu, a javne stranice renderovati bez korisničkih podataka.
- **Angular SSR na Vercel-u:** proveriti da SSR radi u prvom deployu; fallback je Cloudflare Pages.

### Free servisi (stanje po pretrazi, proveriti pre početka)
- **Supabase Free:** 2 aktivna projekta, 0.5 GB baze, 1 GB storage, 5 GB egress, 50k MAU, bez kartice. Pauzira se posle 7 dana neaktivnosti. Nema PITR ni backup-a (ručni `pg_dump`).
- **Vercel Hobby:** besplatno, nekomercijalno; stari nekorišćeni deploy-i se brišu pri >10 GB.
- **Open Library / Google Books:** besplatni API-ji (Google traži ključ, ima dnevnu kvotu).
- **GitHub Free**, **Figma Free** (dizajn), **Sentry Developer** (free plan).
- **Domen:** ~10–15 €/god (jedini stvarni trošak, opciono).
- **Neplanirano:** Render Free (zaspi, ephemeral disk) i Firebase (NoSQL nije pogodan za relacione upite).

> Napomena: brojke su iz sekundarnih izvora. Pre početka proveriti supabase.com/pricing, vercel.com/docs/plans/hobby i angular.dev.

## Struktura projekta (Angular)

```
bookz/
├─ src/
│  ├─ app/
│  │  ├─ core/            # auth servis, supabase klijent, guard-ovi, HTTP interceptor, globalni error handler
│  │  ├─ shared/          # UI komponente (button, input, card, rating, dialog, toast), pipe-ovi, directive-i
│  │  ├─ features/
│  │  │  ├─ home/
│  │  │  ├─ auth/         # login, register, izbor username-a
│  │  │  ├─ books/        # katalog, detalj knjige, pretraga knjiga
│  │  │  ├─ library/      # dodavanje/uklanjanje, owned/wishlist
│  │  │  ├─ reviews/      # recenzije i ocene
│  │  │  ├─ profile/      # javni profil, uređivanje
│  │  │  ├─ search/       # globalna pretraga (knjige + korisnici)
│  │  │  └─ stats/        # javna statistika
│  │  ├─ app.routes.ts
│  │  └─ app.config.ts
│  ├─ locale/             # messages.sr.xlf, messages.en.xlf
│  └─ styles.css          # Tailwind + design tokens (CSS varijable)
├─ server.ts              # Angular SSR (Express) + Supabase server klijent
├─ supabase/
│  ├─ migrations/         # SQL migracije, RLS politike
│  ├─ functions/          # Edge Functions (lookup-book)
│  └─ tests/              # SQL/RLS testovi
├─ e2e/                   # Playwright
├─ CLAUDE.md              # konvencije za Claude Code
└─ .github/workflows/     # CI
```

## Model podataka

- `profiles` — id (= auth.users.id), username (unique, lowercase), display_name, bio, avatar_url, created_at
- `books` — id, isbn13 (unique, nullable), title, authors text[], publisher, published_year, pages, cover_url, genres text[], external_source, external_id, search_vector; **kanonski katalog**, deljen među korisnicima
- `user_books` — user_id, book_id, status (`owned` | `wishlist`), condition (opciono), notes, available_for_trade (bool, za kasnije); unique(user_id, book_id)
- `reviews` — user_id, book_id, rating (1–5, check constraint), body, created_at, updated_at; unique(user_id, book_id)
- `friendships` (faza 10) — requester_id, addressee_id, status (`pending` | `accepted` | `blocked`)
- `book_stats` (view ili materijalizovan pogled) — broj vlasnika, prosečna ocena, broj recenzija

**RLS pravila:** čitanje profila, kolekcija, recenzija i knjiga je javno (i za `anon`); pisanje samo kad je `auth.uid() = user_id`. Knjige može da dodaje/menja samo Edge Function (service role), korisnici samo povezuju knjige sa svojom kolekcijom.

**Indeksi:** GIN nad `search_vector` i trigram indeks nad `profiles.username` i `books.title`; unique indeksi navedeni gore.

## Ključni tokovi

1. **Registracija/prijava:** email + lozinka, opciono Google OAuth. Trigger kreira red u `profiles`; korisnik bira username.
2. **Dodavanje knjige:** pretraga po naslovu/autoru ili unos ISBN-a → Edge Function `lookup-book` (proverava `books`, zatim Open Library, zatim Google Books, kešira rezultat) → veza u `user_books`. Ručni unos kao fallback.
3. **Profilna stranica:** avatar, bio, tabovi "Poseduje" / "Želi", recenzije, najčešći žanrovi.
4. **Recenzija:** 1–5 zvezdica + tekst, jedna po knjizi po korisniku.
5. **Pretraga:** knjige (naslov, autor, ISBN), korisnici (username), "ko poseduje knjigu X".
6. **Gost:** sve čitanje dostupno; akcije za pisanje (dodaj, oceni, recenziraj) vode na prijavu.
7. **Statistika:** najčešće posedovane knjige, prosečne ocene, najpopularniji žanrovi (`/stats`).

## Faze izrade (redosled za Claude Code)

**Faza 0 — Odluke i dokumentacija**
- Potvrditi plan; napisati `CLAUDE.md` (stack, struktura, konvencije, komande za test/build/lint, pravila za i18n i RLS).

**Faza 1 — Dizajn**
- Figma (free): 5 ključnih ekrana (početna, pretraga, profil, detalj knjige, prijava) za desktop i mobilni.
- Design tokens: 2 nivoa sive, jedna akcentna boja, razmaci na 4 px mreži, jedna tipografska skala. Dark mode kroz CSS varijable od početka.

**Faza 2 — Setup**
- `ng new bookz --ssr --style=css` (najnovija verzija); TypeScript strict.
- Tailwind v4, Angular CDK, Lucide ikone.
- angular-eslint, Prettier, Husky + lint-staged; Vitest i Playwright.
- `@angular/localize` i `messages.sr.xlf` / `messages.en.xlf`; od ove faze svi stringovi idu kroz `i18n` atribut.
- GitHub repo; GitHub Actions (lint, typecheck, unit, build, e2e); Vercel projekat povezan sa repom.
- Supabase CLI: `supabase init`, lokalni stack (`supabase start`), `.env.local` (nikad u git).

**Faza 3 — Baza i bezbednost**
- Migracije: tabele, indeksi, `tsvector`/`pg_trgm`, RLS politike, trigger za `profiles`.
- SQL testovi RLS politika (npr. korisnik B ne može da menja kolekciju korisnika A).

**Faza 4 — Auth, SSR spike i profil**
- **Spike (prvo):** dokazati da SSR može da pročita sesiju iz kolačića (`@supabase/ssr` + `REQUEST`/`RESPONSE_INIT`) i da javna stranica renderuje gost ili prijavljen prikaz. Ako ne uspe, primeniti fallback iz rizika.
- Stranice: prijava, registracija, izbor username-a, uređivanje profila, upload avatara (Supabase Storage).
- Guard-ovi (`CanActivateFn`) za zaštićene rute; gost režim za javne.

**Faza 5 — Katalog i kolekcija**
- Edge Function `lookup-book` (Open Library → Google Books fallback, keširanje u `books`, zaštita ključa).
- Detalj knjige, dodavanje/uklanjanje iz kolekcije, status owned/wishlist.

**Faza 6 — Recenzije i ocene**
- CRUD recenzija; komponenta za ocenu (pristupačna, tastatura); prosečna ocena na knjizi.

**Faza 7 — Pretraga i otkrivanje**
- Globalna pretraga (knjige, korisnici), stranica "ko poseduje X", paginacija.
- Javna statistika `/stats` sa `book_stats` pogledom.

**Faza 8 — UI polish, i18n i pristupačnost**
- Prevodi sr/en (`ng extract-i18n`, popuna `.xlf`), jezik u URL-u sa prebacivanjem.
- Empty state, skeleton loading, responzivnost (mobile first), fokus stanja, kontrast (WCAG AA), SEO meta i Open Graph po stranici.

**Faza 9 — Testiranje, bezbednost, deploy**
- Playwright e2e: registracija → dodaj knjigu → oceni → pretraži kao gost.
- Bezbednosni pregled (`/security-review`), `/code-review` pre merge-a.
- Production deploy na Vercel; Sentry; ručni backup baze (`pg_dump` skripta).

**Faza 10 — Kasnije (van MVP-a)**
- Prijatelji (`friendships`), zahtevi za razmenu, poruke (Supabase Realtime), preporuke po sličnom ukusu (sličnost žanrova i ocena), eventualno mobilna aplikacija.

### Kako raditi sa Claude Code
- Jedna faza = jedan ili više zadataka; za svaku fazu prvo plan mode, pa implementacija.
- Jedna grana po fazi, PR ka `main`, preview na Vercel-u pre merge-a.
- Posle svake faze: testovi + `/code-review`; commit poruke dosledno.
- `CLAUDE.md` se ažurira kad se donese odluka.

## Verifikacija plana
- Svaka faza ima proverljiv rezultat: `supabase db reset` prolazi, `ng test` i `ng e2e` su zeleni, `ng build` prolazi za oba jezika, Vercel preview radi.
- Posle faze 4: SSR spike dokazan (gost vidi javni prikaz, prijavljen vidi svoj).
- Posle faze 9: ručni test kao gost, kao korisnik A i korisnik B (B ne sme da menja A-ovu kolekciju; gost ne sme da ocenjuje).
- Lighthouse na javnoj stranici (SEO, a11y ≥ 90).
