import * as z from 'npm:zod@4';

/** Why something is reported; the same list as in the table and in the site's dialog. */
export const REASONS = [
  'insult',
  'threat',
  'spam',
  'personal',
  'picture',
  'fake',
  'wrong',
  'cover',
  'other',
] as const;
export type Reason = (typeof REASONS)[number];

const why = {
  reason: z.enum(REASONS),
  note: z.string().trim().max(500).optional(),
};

/** A new report by a signed-in reader, or `send`: the emails that wait (the database asks). */
export const requestSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('send') }),
  z.object({ action: z.literal('review'), author: z.uuid(), book: z.uuid(), ...why }),
  z.object({ action: z.literal('profile'), author: z.uuid(), ...why }),
  z.object({ action: z.literal('message'), message: z.uuid(), ...why }),
  z.object({ action: z.literal('edition'), book: z.uuid(), ...why }),
]);
export type ReportRequest = z.infer<typeof requestSchema>;
