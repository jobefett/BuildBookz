# Security

Thank you for helping to keep BuildBookz and its readers safe.

## Reporting a vulnerability

Please report it privately, through GitHub:
[**Report a vulnerability**](https://github.com/jobefett/BuildBookz/security/advisories/new).
Only the maintainer sees the report. Please do not open a public issue or pull request about it.

A useful report says:

- what is affected: an address on the site, a file or a request;
- the steps that show it, as few as possible;
- what somebody could do with it.

You will get an answer in the same place, and a note when the fix is live. If you like, you are
named in the published advisory.

## What is covered

- the site, <https://buildbookz.vercel.app>;
- the code in this repository: the app, its server, the database rules and the Edge Function.

The version on `main` is the one that is live, and the only one that gets fixes.

## When you test

- Use accounts of your own, and only their data.
- The whole site runs on your computer, with made-up readers and books: see the commands in
  [CLAUDE.md](CLAUDE.md#commands). Anything that writes a lot belongs there.
- Please leave out load tests, spam and attempts to deceive readers.

Services the site is built on (Supabase, Vercel, Open Library, GitHub) take reports about
themselves through their own pages.
