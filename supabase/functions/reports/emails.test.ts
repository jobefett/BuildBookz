import { describe, expect, it } from 'vitest';

import { type ReportMail, decisionEmails, ownerEmail } from './emails.ts';

const SITE = 'https://site.test';
const row = (change: Partial<ReportMail> = {}): ReportMail => ({
  id: 7,
  mail: 'decided',
  kind: 'review',
  reason: 'insult',
  decision: 'remove',
  explanation: null,
  picture: null,
  book_title: 'Na Drini ćuprija',
  book_slug: 'na-drini-cuprija',
  sent_at: null,
  reporter_email: 'reporter@example.test',
  reporter_lang: 'sr',
  author_email: 'author@example.test',
  author_lang: 'en',
  ...change,
});

describe('the email to the owner', () => {
  it('names the reason in the subject and leads to the dashboard', () => {
    const email = ownerEmail([row({ mail: 'new', decision: null })], 'https://dashboard.test');
    expect(email.to).toBe('contact@buildbookz.com');
    expect(email.subject).toBe('Nova prijava: uvrede ili uznemiravanje');
    expect(email.text).toContain('Broj 7, recenzija, „Na Drini ćuprija“.');
    expect(email.html).toContain('href="https://dashboard.test"');
  });

  it('is one for everything that arrived', () => {
    const email = ownerEmail([row(), row({ id: 8, kind: 'message', book_title: null })], 'x');
    expect(email.subject).toBe('Nove prijave: 2');
    expect(email.text).toContain('Broj 8, poruka. Razlog');
  });
});

describe('the emails after a decision', () => {
  it('go to both, each in their own language', () => {
    const [reporter, author] = decisionEmails(row(), SITE);
    expect(reporter.to).toBe('reporter@example.test');
    expect(reporter.subject).toBe('Pogledali smo tvoju prijavu');
    expect(reporter.text).toContain('„Na Drini ćuprija“. Krši uslove korišćenja');
    expect(reporter.html).toContain(`${SITE}/sr/terms`);
    expect(author.to).toBe('author@example.test');
    expect(author.subject).toBe('Your review was removed');
    expect(author.text).toContain('Reason: insults or harassment.');
    expect(author.text).toContain('we will close the account');
    expect(author.html).toContain(`${SITE}/terms`);
    expect(author.html).not.toContain('/sr/terms');
  });

  it('never tell the author who reported it', () => {
    const [, author] = decisionEmails(row(), SITE);
    expect(author.html).not.toContain('reporter');
  });

  it('say that it stays, only to the one who reported it', () => {
    const emails = decisionEmails(row({ decision: 'keep', author_email: null }), SITE);
    expect(emails).toHaveLength(1);
    expect(emails[0].text).toContain('Ne krši uslove korišćenja, pa ostaje na sajtu.');
    expect(emails[0].text).toContain('možeš da ga blokiraš');
  });

  it('name a message by its day', () => {
    const message = row({
      kind: 'message',
      book_title: null,
      sent_at: '2026-12-30T09:03:00Z',
      author_lang: 'sr',
    });
    expect(decisionEmails(message, SITE)[1].text).toContain('tvoju poruku od 30. 12. 2026. Razlog');
    expect(decisionEmails({ ...message, author_lang: 'en' }, SITE)[1].text).toContain(
      'your message of 30 December 2026. Reason',
    );
  });

  it('do not warn whoever described an edition', () => {
    for (const decision of ['fixed', 'remove'] as const) {
      const edition = row({ kind: 'edition', reason: 'wrong', decision, author_lang: 'sr' });
      const [reporter, author] = decisionEmails(edition, SITE);
      expect(author.text).toContain('po tvom opisu');
      expect(author.text).not.toContain('zatvorićemo');
      expect(author.html).toContain(`${SITE}/sr/books/na-drini-cuprija`);
      expect(reporter.text).toContain(
        decision === 'fixed' ? 'ispravili podatke' : 'uklonili sliku',
      );
    }
  });

  it('have words for every part of a profile', () => {
    for (const decision of ['remove', 'remove_picture', 'remove_about', 'remove_name'] as const) {
      for (const lang of ['sr', 'en']) {
        const profile = row({ kind: 'profile', decision, author_lang: lang, reporter_lang: lang });
        for (const email of decisionEmails(profile, SITE)) {
          expect(email.text).not.toContain('undefined');
        }
      }
    }
  });

  it('carry what the owner wrote, as text', () => {
    const [, author] = decisionEmails(row({ explanation: 'Reč <b>x</b>\ni još' }), SITE);
    expect(author.html).toContain('Reč &lt;b&gt;x&lt;/b&gt;<br />i još');
  });

  it('do not give "something else" as a reason', () => {
    const [, author] = decisionEmails(row({ reason: 'other' }), SITE);
    expect(author.text).not.toContain('something else');
    expect(author.text).toContain('The terms of use do not allow it.');
  });

  it('keep their keys through every try', () => {
    expect(decisionEmails(row(), SITE).map((email) => email.key)).toEqual([
      'report-7-reporter',
      'report-7-author',
    ]);
  });
});
