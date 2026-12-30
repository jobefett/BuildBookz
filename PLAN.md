# BuildBookz — plan and roadmap

A minimalist public website where readers keep their own book collection, write reviews and ratings, and find other readers: who owns a book, who has similar taste, who would swap. A guest can browse, search and see statistics; adding, rating and writing need an account. Two things were decided at the start and hold for everything below: Serbian and English from the first screen, and access rules in the database.

Stack, conventions and the main decisions are in [CLAUDE.md](CLAUDE.md).

## Done

| Phase | What it brought | Finished |
|---|---|---|
| 0–1. Decisions, design | Working rules, six design directions as HTML prototypes | 2026-12-08 |
| 2. Setup | Angular with SSR, CI, deploy on Vercel | 2026-12-08 |
| 3. Database | Schema, row level security, pgTAP tests | 2026-12-09 |
| 4. Accounts | Sign-up with a confirmed email, session on the SSR server, profiles, avatars | 2026-12-09 |
| 5. Catalogue and shelf | `lookup-book`, catalogue, book page, library | 2026-12-10 |
| 6. Reviews | Ratings 1–5, written reviews | 2026-12-11 |
| 7. Discovery | Search, readers, similar taste, statistics, paging | 2026-12-13 |
| 8. Polish | SEO, skeletons, accessibility checks | 2026-12-13 |
| 9. Testing and security | End-to-end journey, security headers and CSP, backups, Lighthouse in CI | 2026-12-14 |
| 10. Social | Friends, trades, recommendations; then messages and blocking | 2026-12-15 |
| Improvements | Finishing a trade, offers and wishes of all readers, grouped menu, faster adding | 2026-12-18 |
| 11. Redesign | "Čitaonica": covers in 3D, a shelf of spines, three palettes, swap tickets | 2026-12-20 |
| Feedback round | Quick guide, trades with an explicit gift, own trades apart from all trades, editions, titles in other languages, drawn covers | 2026-12-23 |
| 12. Care for the catalogue | A fair share of `lookup-book` for every reader, the server next to the database, MIT licence | 2026-12-26 |
| 13. Care for the readers | A profile that comes with the confirmed email, a fair share of messages and requests, security policy, monthly library updates | 2026-12-26 |
| 14. Own address | `buildbookz.com`, English as the default language, emails in the reader's language, a database of their own for previews | 2026-12-26 |
| 15. The account | A page to change the password and the address, choose the language of the emails or delete the account; a new password through the email, a check for bots and for leaked passwords | 2026-12-27 |
| 16. Privacy and terms | Both pages in plain words, reporting a review, a profile, a message or an edition, emails about what was decided, the letters served from the site itself | 2026-12-30 |

## Next

**Sign-in with other accounts** (OpenID Connect), the last open item of the feedback round.

## Ideas, not scheduled

- A colour for every trade status, so that a withdrawn trade is not taken for a finished one.
- Ratings of readers after a trade.
- A reader's photo of their own copy, on their shelf and in trades.
- A table of events for the friends feed, which could also feed notifications.

## How a piece of work goes

1. Open questions first. What changes the look gets an HTML prototype to choose from.
2. One branch, one PR. Schema changes are migrations with tests.
3. Lint, types, unit, database and browser tests, build; then the user's review.
4. After approval: migration, Edge Function, merge.
