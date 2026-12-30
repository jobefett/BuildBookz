/**
 * reports: takes what readers report and sends the emails about it. The owner decides in the
 * dashboard (table `reports`); the database then removes the content and asks for the emails.
 *
 * POST { action: 'review', author, book, reason, note? }   → {}
 * POST { action: 'profile', author, reason, note? }        → {}
 * POST { action: 'message', message, reason, note? }       → {}
 * POST { action: 'edition', book, reason, note? }          → {}
 * POST { action: 'send' }                                  → {}  (no sign-in: it only makes the
 *                                                             emails that wait go out)
 * An error answers { error: code, wait? }; `too_many` says how many seconds to wait.
 *
 * Secrets: RESEND_API_KEY. Without it nothing is sent (previews); the local stack has
 * MAILPIT_URL in config.jsonc instead.
 */
import { CORS, SITE_URL, SUPABASE_URL, admin, json, readerOf } from '../_shared/server.ts';
import { OWNER, type Email, type ReportMail, decisionEmails, ownerEmail } from './emails.ts';
import { requestSchema } from './request.ts';

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');
const MAILPIT_URL = Deno.env.get('MAILPIT_URL');
const FROM = { name: 'BuildBookz', email: 'noreply@buildbookz.com' };
/** Resend takes a few requests a second. */
const PAUSE_MS = 600;

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'invalid_request' }, 400);
  }
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) return json({ error: 'invalid_request' }, 400);
  const asked = parsed.data;

  if (asked.action === 'send') {
    EdgeRuntime.waitUntil(sendWaiting());
    return json({}, 202);
  }

  const reader = await readerOf(request);
  if (!reader) return json({ error: 'unauthorized' }, 401);
  if (asked.reason === 'other' && !asked.note) return json({ error: 'invalid_request' }, 400);

  const { error } = await admin.rpc('add_report', {
    reader,
    kind: asked.action,
    reason: asked.reason,
    note: asked.note ?? null,
    sender: `${SUPABASE_URL}/functions/v1/reports`,
    author: 'author' in asked ? asked.author : null,
    book: 'book' in asked ? asked.book : null,
    message: 'message' in asked ? asked.message : null,
  });
  if (error?.code === 'PT404') return json({ error: 'not_there' }, 404);
  if (error?.code === 'PT429') return json({ error: 'too_many', wait: Number(error.details) }, 429);
  if (error) {
    console.error('add_report failed', error);
    return json({ error: 'internal' }, 500);
  }
  EdgeRuntime.waitUntil(sendWaiting());
  return json({});
});

/** Whatever fails here is tried again by the hourly job. */
async function sendWaiting(): Promise<void> {
  try {
    const { data, error } = await admin.rpc('take_report_mails');
    if (error) throw error;
    const rows = (data ?? []) as ReportMail[];
    const fresh = rows.filter((row) => row.mail === 'new');
    if (fresh.length) {
      await deliver(ownerEmail(fresh, dashboard()));
      await sent(fresh, 'new');
    }
    for (const row of rows.filter((one) => one.mail === 'decided')) {
      try {
        await removePicture(row.picture);
        for (const email of decisionEmails(row, SITE_URL)) await deliver(email);
        await sent([row], 'decided');
      } catch (failure) {
        console.error(`emails of report ${row.id} failed`, failure);
      }
    }
  } catch (failure) {
    console.error('emails about reports failed', failure);
  }
}

async function sent(rows: readonly ReportMail[], what: ReportMail['mail']): Promise<void> {
  const { error } = await admin.rpc('report_mails_sent', { ids: rows.map((row) => row.id), what });
  if (error) throw error;
}

/** The profile no longer names the file; only the Storage API can remove it. */
async function removePicture(path: string | null): Promise<void> {
  if (!path) return;
  const { error } = await admin.storage.from('avatars').remove([path]);
  if (error) throw error;
}

async function deliver(email: Email): Promise<void> {
  const { to, subject, html, text } = email;
  if (RESEND_API_KEY) {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${RESEND_API_KEY}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': email.key,
      },
      body: JSON.stringify({
        from: `${FROM.name} <${FROM.email}>`,
        to: [to],
        reply_to: OWNER,
        subject,
        html,
        text,
      }),
    });
    if (!response.ok) throw new Error(`Resend ${response.status}: ${await response.text()}`);
    await response.body?.cancel();
    await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
    return;
  }
  if (MAILPIT_URL) {
    const response = await fetch(`${MAILPIT_URL}/api/v1/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        From: { Name: FROM.name, Email: FROM.email },
        To: [{ Email: to }],
        ReplyTo: [{ Email: OWNER }],
        Subject: subject,
        HTML: html,
        Text: text,
      }),
    });
    if (!response.ok) throw new Error(`Mailpit ${response.status}: ${await response.text()}`);
    await response.body?.cancel();
    return;
  }
  console.warn(`RESEND_API_KEY is not set: "${email.key}" was not sent`);
}

/** Where the owner decides: the Table Editor of this project. */
function dashboard(): string {
  const ref = new URL(SUPABASE_URL).hostname.match(/^([a-z]{20})\.supabase\.co$/)?.[1];
  return ref
    ? `https://supabase.com/dashboard/project/${ref}/editor`
    : 'http://127.0.0.1:54323/project/default/editor';
}
