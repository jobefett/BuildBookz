/**
 * The emails about reports. Like all emails of the site they never show what a reader typed: the
 * owner reads that in the dashboard, and the author knows it by the book or the date.
 */
import type { Reason } from './request.ts';

type Lang = 'sr' | 'en';

/** A row of take_report_mails(). */
export interface ReportMail {
  id: number;
  mail: 'new' | 'decided';
  kind: 'review' | 'profile' | 'message' | 'edition';
  reason: Reason;
  decision: 'keep' | 'remove' | 'remove_picture' | 'remove_about' | 'remove_name' | 'fixed' | null;
  /** Written by the owner for the author. */
  explanation: string | null;
  picture: string | null;
  book_title: string | null;
  book_slug: string | null;
  /** When a reported message was sent. */
  sent_at: string | null;
  reporter_email: string;
  reporter_lang: string | null;
  /** Only when something was removed or corrected, and only in one of the reports about it. */
  author_email: string | null;
  author_lang: string | null;
}

export interface Email {
  /** The same for every try, so that a repeated one is not delivered twice. */
  key: string;
  to: string;
  subject: string;
  html: string;
  text: string;
}

export const OWNER = 'contact@buildbookz.com';

const REASON: Record<Lang, Record<Reason, string>> = {
  sr: {
    insult: 'uvrede ili uznemiravanje',
    threat: 'pretnje ili govor mržnje',
    spam: 'reklama ili prevara',
    personal: 'tuđi lični podaci',
    picture: 'neprikladna slika',
    fake: 'lažno predstavljanje',
    wrong: 'netačni podaci o izdanju',
    cover: 'pogrešna ili neprikladna slika korice',
    other: 'nešto drugo',
  },
  en: {
    insult: 'insults or harassment',
    threat: 'threats or hate speech',
    spam: 'advertising or a scam',
    personal: 'somebody else’s personal data',
    picture: 'an inappropriate picture',
    fake: 'pretending to be somebody else',
    wrong: 'wrong details of the edition',
    cover: 'a wrong or inappropriate cover',
    other: 'something else',
  },
};
const KIND = { review: 'recenzija', profile: 'profil', message: 'poruka', edition: 'izdanje' };

/** One email to the owner about everything that arrived, always in Serbian. */
export function ownerEmail(rows: readonly ReportMail[], dashboard: string): Email {
  const one = rows.length === 1;
  return build({
    key: `reports-new-${rows.map((row) => row.id).join('-')}`,
    to: OWNER,
    lang: 'sr',
    subject: one ? `Nova prijava: ${REASON.sr[rows[0].reason]}` : `Nove prijave: ${rows.length}`,
    title: one ? 'Stigla je prijava' : 'Stigle su prijave',
    paragraphs: rows.map((row) => {
      const book = row.book_title ? `, „${row.book_title}“` : '';
      return `Broj ${row.id}, ${KIND[row.kind]}${book}. Razlog: ${REASON.sr[row.reason]}.`;
    }),
    button: { label: 'Otvori prijave', url: dashboard },
    small:
      'Sadržaj i imena su u tabeli „reports“. Odluku biraš u koloni „decision“, a ostalo ide samo.',
  });
}

/** After a decision: to the reader who reported, and to the author of what was changed. */
export function decisionEmails(row: ReportMail, site: string): Email[] {
  const emails = [reporterEmail(row, site)];
  if (row.author_email) emails.push(authorEmail(row, row.author_email, site));
  return emails;
}

function authorEmail(row: ReportMail, to: string, site: string): Email {
  const lang = langOf(row.author_lang);
  const sr = lang === 'sr';
  const book = quoted(row, lang);
  const own = row.explanation?.trim() ? [row.explanation.trim()] : [];
  const mistake = sr
    ? 'Ako misliš da je ovo greška, odgovori na ovaj mejl i pogledaćemo ponovo.'
    : 'If you think this is a mistake, answer this email and we will look again.';
  const key = `report-${row.id}-author`;

  // an edition is a matter of facts: nobody is warned
  if (row.kind === 'edition') {
    const fixed = row.decision === 'fixed';
    const what = sr
      ? fixed
        ? `Ispravili smo podatke o izdanju knjige ${book}, koje je u katalogu po tvom opisu.`
        : `Uklonili smo sliku korice sa izdanja knjige ${book}, koje je u katalogu po tvom opisu.`
      : fixed
        ? `We corrected the details of an edition of ${book} that is in the catalogue by your description.`
        : `We removed the picture of the cover from an edition of ${book} that is in the catalogue by your description.`;
    return build({
      key,
      to,
      lang,
      subject: sr ? 'Izmena izdanja iz kataloga' : 'A change to an edition in the catalogue',
      title: sr ? 'Izmenili smo izdanje' : 'We changed an edition',
      paragraphs: [what, ...own],
      button: {
        label: sr ? 'Pogledaj izdanje' : 'See the edition',
        url: bookPage(row, lang, site),
      },
      small: mistake,
    });
  }

  const texts = removedText(row, lang, book);
  const reason =
    row.reason === 'other'
      ? sr
        ? 'To nije dozvoljeno po uslovima korišćenja.'
        : 'The terms of use do not allow it.'
      : sr
        ? `Razlog: ${REASON.sr[row.reason]}. To nije dozvoljeno po uslovima korišćenja.`
        : `Reason: ${REASON.en[row.reason]}. The terms of use do not allow it.`;
  const warning = sr
    ? 'Ako se ovo ponovi, zatvorićemo nalog.'
    : 'If this happens again, we will close the account.';
  return build({
    key,
    to,
    lang,
    subject: texts.title,
    title: texts.title,
    paragraphs: [`${texts.what} ${reason}`, ...own, warning],
    button: { label: sr ? 'Uslovi korišćenja' : 'Terms of use', url: page('/terms', lang, site) },
    small: mistake,
  });
}

/** What was removed from the site, told to its author. */
function removedText(row: ReportMail, lang: Lang, book: string): { title: string; what: string } {
  const sr = lang === 'sr';
  if (row.kind === 'review') {
    return sr
      ? {
          title: 'Tvoja recenzija je uklonjena',
          what: `Uklonili smo tekst tvoje recenzije knjige ${book}. Ocena je ostala.`,
        }
      : {
          title: 'Your review was removed',
          what: `We removed the text of your review of ${book}. Your rating stays.`,
        };
  }
  if (row.kind === 'message') {
    const day = new Intl.DateTimeFormat(sr ? 'sr-Latn' : 'en-GB', {
      ...(sr ? { day: 'numeric', month: 'numeric', year: 'numeric' } : { dateStyle: 'long' }),
      timeZone: 'Europe/Belgrade',
    }).format(new Date(row.sent_at ?? 0));
    return sr
      ? { title: 'Tvoja poruka je uklonjena', what: `Uklonili smo tvoju poruku od ${day}` }
      : { title: 'Your message was removed', what: `We removed your message of ${day}.` };
  }
  const what: Record<string, [string, string]> = {
    remove: [
      'Uklonili smo sliku, tekst „O meni“ i grad sa tvog profila.',
      'We removed the picture, the “About me” text and the city from your profile.',
    ],
    remove_picture: ['Uklonili smo sliku sa tvog profila.', 'We removed your profile picture.'],
    remove_about: [
      'Uklonili smo tekst „O meni“ i grad sa tvog profila.',
      'We removed the “About me” text and the city from your profile.',
    ],
    remove_name: [
      'Uklonili smo ime i korisničko ime sa tvog profila. Novo biraš kad sledeći put otvoriš sajt.',
      'We removed the name and the username from your profile. You choose new ones the next time you open the site.',
    ],
  };
  return {
    title: sr ? 'Deo tvog profila je uklonjen' : 'A part of your profile was removed',
    what: what[row.decision ?? 'remove'][sr ? 0 : 1],
  };
}

function reporterEmail(row: ReportMail, site: string): Email {
  const lang = langOf(row.reporter_lang);
  const sr = lang === 'sr';
  const book = quoted(row, lang);
  const keep = row.decision === 'keep';
  const about: Record<ReportMail['kind'], () => [string, string]> = {
    review: () =>
      keep
        ? [
            `Pogledali smo recenziju knjige ${book}. Ne krši uslove korišćenja, pa ostaje na sajtu.`,
            `We looked at the review of ${book}. It does not break the terms of use, so it stays on the site.`,
          ]
        : [
            `Pogledali smo recenziju knjige ${book}. Krši uslove korišćenja, pa smo je uklonili.`,
            `We looked at the review of ${book}. It breaks the terms of use, so we removed it.`,
          ],
    message: () =>
      keep
        ? [
            'Pogledali smo poruku. Ne krši uslove korišćenja, pa ostaje u razgovoru.',
            'We looked at the message. It does not break the terms of use, so it stays in the conversation.',
          ]
        : [
            'Pogledali smo poruku. Krši uslove korišćenja, pa smo je uklonili.',
            'We looked at the message. It breaks the terms of use, so we removed it.',
          ],
    profile: () =>
      keep
        ? [
            'Pogledali smo profil. Ne krši uslove korišćenja, pa ostaje na sajtu.',
            'We looked at the profile. It does not break the terms of use, so it stays on the site.',
          ]
        : [
            'Pogledali smo profil i uklonili ono što krši uslove korišćenja.',
            'We looked at the profile and removed what breaks the terms of use.',
          ],
    edition: () =>
      keep
        ? [
            `Pogledali smo izdanje knjige ${book}. Greška nije nađena, pa ostaje kako jeste.`,
            `We looked at the edition of ${book} and found no mistake, so it stays as it is.`,
          ]
        : row.decision === 'fixed'
          ? [
              `Pogledali smo izdanje knjige ${book} i ispravili podatke.`,
              `We looked at the edition of ${book} and corrected its details.`,
            ]
          : [
              `Pogledali smo izdanje knjige ${book} i uklonili sliku korice.`,
              `We looked at the edition of ${book} and removed the picture of its cover.`,
            ],
  };
  const block =
    keep && row.kind !== 'edition'
      ? [
          sr
            ? 'Ako ne želiš poruke i zahteve od ovog čitaoca, možeš da ga blokiraš.'
            : 'If you do not want messages and requests from this reader, you can block them.',
        ]
      : [];
  return build({
    key: `report-${row.id}-reporter`,
    to: row.reporter_email,
    lang,
    subject: sr ? 'Pogledali smo tvoju prijavu' : 'We looked at your report',
    title: sr ? 'Pogledali smo tvoju prijavu' : 'We looked at your report',
    paragraphs: [
      `${sr ? 'Hvala na prijavi.' : 'Thank you for the report.'} ${about[row.kind]()[sr ? 0 : 1]}`,
      ...block,
    ],
    button:
      row.kind === 'edition'
        ? { label: sr ? 'Pogledaj izdanje' : 'See the edition', url: bookPage(row, lang, site) }
        : { label: sr ? 'Uslovi korišćenja' : 'Terms of use', url: page('/terms', lang, site) },
    small: sr
      ? 'Ako misliš da smo pogrešili, odgovori na ovaj mejl.'
      : 'If you think we are wrong, answer this email.',
  });
}

// ---------------------------------------------------------------------------

/** Accounts from before the choice of a language get the emails in English, as in the templates. */
function langOf(lang: string | null): Lang {
  return lang === 'sr' ? 'sr' : 'en';
}

function quoted(row: ReportMail, lang: Lang): string {
  const title = row.book_title ?? '';
  return lang === 'sr' ? `„${title}“` : `“${title}”`;
}

/** English has no prefix in the address. */
function page(path: string, lang: Lang, site: string): string {
  return `${site}${lang === 'sr' ? '/sr' : ''}${path}`;
}

function bookPage(row: ReportMail, lang: Lang, site: string): string {
  return page(row.book_slug ? `/books/${encodeURIComponent(row.book_slug)}` : '/books', lang, site);
}

interface Parts {
  key: string;
  to: string;
  lang: Lang;
  subject: string;
  title: string;
  paragraphs: string[];
  button: { label: string; url: string };
  small: string;
}

/** The look of supabase/templates/*.html: tables and inline styles, as mail programs need them. */
function build({ key, to, lang, subject, title, paragraphs, button, small }: Parts): Email {
  const text = [title, ...paragraphs, `${button.label}: ${button.url}`, small].join('\n\n');
  const html = `<!doctype html>
<html lang="${lang}">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="color-scheme" content="light" />
  </head>
  <body style="margin: 0; padding: 0; background-color: #f0efec">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: #f0efec">
      <tr>
        <td align="center" style="padding: 32px 16px">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width: 480px; background-color: #ffffff; border-radius: 12px; font-family: Arial, Helvetica, sans-serif; color: #131a2c">
            <tr>
              <td style="padding: 0 32px">
                <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                  <tr>
                    <td style="padding: 20px 18px 16px; background-color: #b34a16; font-size: 20px; color: #ffffff"><strong>Build</strong>Bookz</td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding: 28px 32px 0">
                <h1 style="margin: 0; font-family: Georgia, 'Times New Roman', serif; font-size: 26px; line-height: 1.2; font-weight: normal">${escape(title)}</h1>
${paragraphs.map((p) => `                <p style="margin: 14px 0 0; font-size: 16px; line-height: 1.5">${escape(p)}</p>`).join('\n')}
              </td>
            </tr>
            <tr>
              <td style="padding: 24px 32px 0">
                <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                  <tr>
                    <td style="background-color: #131a2c; border-radius: 8px">
                      <a href="${escape(button.url)}" style="display: inline-block; padding: 14px 24px; font-size: 16px; font-weight: bold; color: #ffffff; text-decoration: none">${escape(button.label)}</a>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding: 16px 32px 32px; font-size: 13px; line-height: 1.5; color: #57606f">${escape(small)}</td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>
`;
  return { key, to, subject, html, text };
}

function escape(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/\n/g, '<br />');
}
