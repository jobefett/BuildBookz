// `import { z }` would bring the messages of every language Zod knows (about 300 kB)
import * as z from 'zod';

import { toIsbn13 } from '../books/isbn';

// Our Content-Security-Policy forbids eval; without this Zod probes `new Function` on first
// use (caught, but reported as a CSP violation) before falling back to the same code path.
z.config({ jitless: true });

/**
 * The single source of validation for forms (and later Edge Functions).
 * The limits mirror the database constraints in supabase/migrations.
 */
export const USERNAME_PATTERN = /^[a-z0-9._]{3,30}$/;
export const PASSWORD_MIN = 8;

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(USERNAME_PATTERN, {
    error: $localize`:@@validation.username:3–30 znakova: mala slova, brojevi, tačka ili donja crta.`,
  });

export const emailSchema = z
  .string()
  .trim()
  .pipe(z.email({ error: $localize`:@@validation.email:Unesi ispravnu email adresu.` }));

export const passwordSchema = z.string().min(PASSWORD_MIN, {
  error: $localize`:@@validation.password:Lozinka mora imati bar ${PASSWORD_MIN}:min: znakova.`,
});

/** A password that exists already: the server decides whether it is right. */
export const typedPasswordSchema = z
  .string()
  .min(1, { error: $localize`:@@validation.required:Obavezno polje.` });

export const signInSchema = z.object({ email: emailSchema, password: typedPasswordSchema });

export const signUpSchema = z.object({
  username: usernameSchema,
  email: emailSchema,
  password: passwordSchema,
});

export const profileSchema = z.object({
  display_name: z
    .string()
    .trim()
    .min(1, { error: $localize`:@@validation.required:Obavezno polje.` })
    .max(60, { error: $localize`:@@validation.max60:Najviše 60 znakova.` }),
  city: z
    .string()
    .trim()
    .max(60, { error: $localize`:@@validation.max60:Najviše 60 znakova.` }),
  bio: z
    .string()
    .trim()
    .max(500, { error: $localize`:@@validation.max500:Najviše 500 znakova.` }),
});

/** Mirrors reviews.body (at most 4000 characters, never blank: empty text means no text). */
export const REVIEW_MAX = 4000;

const ratingError = $localize`:@@validation.rating:Izaberi ocenu od 1 do 5.`;

export const ratingSchema = z
  .number({ error: ratingError })
  .int({ error: ratingError })
  .min(1, { error: ratingError })
  .max(5, { error: ratingError });

export const reviewSchema = z.object({
  rating: ratingSchema,
  body: z
    .string()
    .trim()
    .max(REVIEW_MAX, {
      error: $localize`:@@validation.reviewMax:Najviše ${REVIEW_MAX}:max: znakova.`,
    }),
});

/** An edition a reader describes; mirrors the request schema of lookup-book. */
const yearRange = (value: string) =>
  /^\d{4}$/.test(value) && Number(value) >= 1450 && Number(value) <= new Date().getFullYear() + 1;

export const editionSchema = z.object({
  isbn: z
    .string()
    .trim()
    .refine((value) => !value || toIsbn13(value) !== null, {
      error: $localize`:@@validation.isbn:Ovo nije ispravan ISBN. Proveri cifre.`,
    }),
  title: z
    .string()
    .trim()
    .min(1, { error: $localize`:@@validation.editionTitle:Upiši naslov kako piše na koricama.` })
    .max(300, { error: $localize`:@@validation.max300:Najviše 300 znakova.` }),
  publisher: z
    .string()
    .trim()
    .max(200, { error: $localize`:@@validation.max200:Najviše 200 znakova.` }),
  year: z
    .string()
    .trim()
    .refine((value) => !value || yearRange(value), {
      error: $localize`:@@validation.editionYear:Proveri godinu izdanja.`,
    }),
  language: z.string(),
  pages: z
    .string()
    .trim()
    .refine((value) => !value || (/^\d{1,5}$/.test(value) && Number(value) > 0), {
      error: $localize`:@@validation.pages:Proveri broj strana.`,
    }),
});

/** Mirrors trade_requests.note (at most 500 characters; empty means no note). */
export const TRADE_NOTE_MAX = 500;
/** Mirrors trade_contacts.contact (at most 200 characters; empty deletes the contact). */
export const TRADE_CONTACT_MAX = 200;

export const tradeRequestSchema = z.object({
  note: z
    .string()
    .trim()
    .max(TRADE_NOTE_MAX, {
      error: $localize`:@@validation.max500:Najviše 500 znakova.`,
    }),
});

/** Mirrors trade_requests.failed_note: the reader's own words when the reason is "other". */
export const TRADE_FAIL_NOTE_MAX = 200;
export const tradeFailNoteSchema = z
  .string()
  .trim()
  .min(1, { error: $localize`:@@validation.failNote:Napiši ukratko šta se desilo.` })
  .max(TRADE_FAIL_NOTE_MAX, { error: $localize`:@@validation.max200:Najviše 200 znakova.` });

/** Mirrors reports.note: needed only when the reason is "something else". */
export const REPORT_NOTE_MAX = 500;
export const reportNoteSchema = (needed: boolean) =>
  z
    .string()
    .trim()
    .min(needed ? 1 : 0, { error: $localize`:@@validation.reportNote:Napiši šta nije u redu.` })
    .max(REPORT_NOTE_MAX, { error: $localize`:@@validation.max500:Najviše 500 znakova.` });

export const tradeContactSchema = z
  .string()
  .trim()
  .max(TRADE_CONTACT_MAX, { error: $localize`:@@validation.max200:Najviše 200 znakova.` });

/** Mirrors messages.body (1–2000 characters, never blank). */
export const MESSAGE_MAX = 2000;

export const messageSchema = z
  .string()
  .trim()
  .min(1, { error: $localize`:@@validation.messageEmpty:Napiši poruku.` })
  .max(MESSAGE_MAX, {
    error: $localize`:@@validation.messageMax:Najviše ${MESSAGE_MAX}:max: znakova.`,
  });

export type SignIn = z.infer<typeof signInSchema>;
export type SignUp = z.infer<typeof signUpSchema>;
export type ProfileForm = z.infer<typeof profileSchema>;
export type ReviewForm = z.infer<typeof reviewSchema>;
export type TradeRequestForm = z.infer<typeof tradeRequestSchema>;
