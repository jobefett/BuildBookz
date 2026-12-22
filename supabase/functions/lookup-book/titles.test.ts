import { describe, expect, it } from 'vitest';

import { askWikidata, titleKey } from './titles.ts';
import type { Fetch } from './sources.ts';

/** Wikidata with one item: its Serbian label and English description. */
const wikidata = (text: string, label: string, description: string): Fetch =>
  (async () =>
    new Response(JSON.stringify({ search: [{ label, description, match: { text } }] }))) as Fetch;

describe('askWikidata', () => {
  it('reads the author from the description', async () => {
    const cases: [string, string, string, string][] = [
      ['Дина', 'Dune', '1965 science fiction novel by Frank Herbert', 'Frank Herbert'],
      ['Преображај', 'The Metamorphosis', 'novella by Franz Kafka', 'Franz Kafka'],
      [
        'Мали принц',
        'The Little Prince',
        'French novella by Antoine de Saint-Exupéry, 1943',
        'Antoine de Saint-Exupéry',
      ],
      [
        'Мајстор и Маргарита',
        'The Master and Margarita',
        'novel by the Russian writer Mikhail Bulgakov published in 1967',
        'Mikhail Bulgakov',
      ],
      ['Ловац у житу', 'The Catcher in the Rye', '1951 novel by J. D. Salinger', 'J. D. Salinger'],
    ];
    for (const [text, original_title, description, author] of cases) {
      const answer = await askWikidata(wikidata(text, original_title, description), text);
      expect(answer).toEqual({ original_title, author });
    }
  });

  it('takes only books with exactly that title and a named author', async () => {
    const ask = (text: string, description: string) =>
      askWikidata(wikidata(text, 'Dune', description), 'dina');
    expect(await ask('Дина', '2021 film by Denis Villeneuve')).toBeNull();
    expect(await ask('Дина (роман)', 'novel by Frank Herbert')).toBeNull();
    expect(await ask('Дина', '1965 novel')).toBeNull();
    expect(await ask('Dina', 'novel by Frank Herbert')).not.toBeNull();
  });

  it('remembers a title the same way in both scripts', () => {
    expect(titleKey('Задужбина')).toBe('zaduzbina');
    expect(titleKey(' Zadužbina! ')).toBe('zaduzbina');
  });
});
