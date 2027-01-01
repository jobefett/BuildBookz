import { Injectable, inject } from '@angular/core';

import { refusalOf } from '../data/refusal';
import { Supabase } from '../supabase/supabase';

/** Who wrote the reported content. */
export interface ReportedReader {
  id: string;
  name: string;
}

/** What is reported, with the text the dialog shows. */
export type ReportTarget =
  | {
      kind: 'review';
      author: ReportedReader;
      book: { id: string; title: string };
      text: string;
    }
  | { kind: 'profile'; author: ReportedReader; text: string }
  | { kind: 'message'; author: ReportedReader; message: string; text: string }
  | { kind: 'edition'; book: { id: string }; text: string };

/** The same list as in the table `reports` and in its Edge Function. */
export type ReportReason =
  'insult' | 'threat' | 'spam' | 'personal' | 'picture' | 'fake' | 'wrong' | 'cover' | 'other';

export type ReportResult =
  { ok: true } | { ok: false; code: 'not_there' | 'too_many' | 'failed'; wait?: number };

/** Reports of inappropriate content or wrong editions; only the owner of the site reads them. */
@Injectable({ providedIn: 'root' })
export class Reports {
  private readonly supabase = inject(Supabase);

  async send(target: ReportTarget, reason: ReportReason, note: string): Promise<ReportResult> {
    if (!this.supabase.client) return { ok: false, code: 'failed' };
    const { error } = await this.supabase.client.functions.invoke('reports', {
      body: { action: target.kind, ...named(target), reason, ...(note ? { note } : {}) },
    });
    if (!error) return { ok: true };
    const refusal = await refusalOf(error);
    if (refusal.error === 'not_there') return { ok: false, code: 'not_there' };
    return refusal.error === 'too_many'
      ? { ok: false, code: 'too_many', wait: refusal.wait }
      : { ok: false, code: 'failed' };
  }
}

/** The content by its ids: the function reads the text itself. */
function named(target: ReportTarget): Record<string, string> {
  switch (target.kind) {
    case 'review':
      return { author: target.author.id, book: target.book.id };
    case 'profile':
      return { author: target.author.id };
    case 'message':
      return { message: target.message };
    case 'edition':
      return { book: target.book.id };
  }
}
