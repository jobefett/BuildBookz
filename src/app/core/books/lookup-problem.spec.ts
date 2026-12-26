import type { SupabaseClient } from '@supabase/supabase-js';

import type { Database } from '../supabase/database.types';
import { callLookup } from './lookup-function';
import { LookupProblem, lookupProblem, tooManyOf } from './lookup-problem';

/** A client whose lookup-book answers with this status and body. */
const answering = (status: number, body: unknown) =>
  ({
    functions: {
      invoke: async () => ({
        data: null,
        error: { context: new Response(JSON.stringify(body), { status }) },
      }),
    },
  }) as unknown as SupabaseClient<Database>;

describe('lookup problems', () => {
  it('tell a reader who asked too much how long to wait', async () => {
    const client = answering(429, { error: 'too_many', edition: null, wait: 200 });
    const result = await callLookup(client, { action: 'search' });
    expect(result).toEqual({ ok: false, code: 'too_many', edition: null, wait: 200 });
    if (result.ok) return;
    expect(lookupProblem(result, 'Nije uspelo.')).toBe(
      'Previše zahteva za kratko vreme. Nastavi za oko 4 min.',
    );
    expect(tooManyOf(new LookupProblem(result))).toContain('4 min.');
    expect(tooManyOf(new LookupProblem({ ...result, wait: 5 * 3600 }))).toContain('5 h.');
    expect(tooManyOf(new LookupProblem({ ...result, wait: 3 }))).toContain('1 min.');
  });

  it('keep their own words for a source that does not answer, and the given ones otherwise', async () => {
    const down = await callLookup(answering(502, { error: 'upstream' }), {});
    const broken = await callLookup(answering(500, { error: 'internal' }), {});
    if (down.ok || broken.ok) throw new Error('expected failures');
    expect(lookupProblem(down, 'Nije uspelo.')).toContain('Izvor knjiga trenutno ne odgovara');
    expect(lookupProblem(broken, 'Nije uspelo.')).toBe('Nije uspelo.');
    expect(tooManyOf(new LookupProblem(down))).toBeNull();
    expect(tooManyOf(new Error('x'))).toBeNull();
  });
});
