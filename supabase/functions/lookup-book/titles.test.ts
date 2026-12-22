import { describe, expect, it } from 'vitest';

import {
  type AskWikimedia,
  askWikidata,
  askWikipedia,
  mentionsIn,
  titleKey,
  wikimedia,
} from './titles.ts';
import type { Fetch } from './sources.ts';

interface Item {
  label?: string;
  about: string;
  names: string[];
}

/** Wikidata that finds these items, in this order. */
const wikidata = (...items: Item[]): AskWikimedia =>
  (async (_host: string, params: Record<string, string>) =>
    params['action'] === 'query'
      ? {
          query: {
            pages: items.map(({ label, about }, index) => ({
              title: `Q${index}`,
              index,
              entityterms: { label: label ? [label] : undefined, description: [about] },
            })),
          },
        }
      : {
          entities: Object.fromEntries(
            items.map(({ names }, index) => [
              `Q${index}`,
              {
                labels: { sr: { value: names[0] } },
                aliases: { hr: names.map((value) => ({ value })) },
              },
            ]),
          ),
        }) as AskWikimedia;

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
    for (const [name, label, about, author] of cases) {
      const answer = await askWikidata(wikidata({ label, about, names: [name] }), name);
      expect(answer).toEqual({ original_title: label, author });
    }
  });

  it('knows a name in any language, and takes only the item called exactly so', async () => {
    const ask = wikidata(
      {
        label: 'Foundation and Empire',
        about: '1952 novel by Isaac Asimov',
        names: ['Zadužbina i carstvo'],
      },
      {
        label: 'Foundation',
        about: '1951 novel by Isaac Asimov',
        names: ['Задужбина', 'Zadužbina'],
      },
    );
    expect(await askWikidata(ask, 'zaduzbina')).toEqual({
      original_title: 'Foundation',
      author: 'Isaac Asimov',
    });
    expect(await askWikidata(ask, 'carstvo')).toBeNull();
  });

  it('takes only books with a named author and an English title', async () => {
    const ask = (about: string, label?: string) =>
      askWikidata(wikidata({ label, about, names: ['Dina'] }), 'dina');
    expect(await ask('2021 film by Denis Villeneuve', 'Dune')).toBeNull();
    expect(await ask('1965 novel', 'Dune')).toBeNull();
    expect(await ask('novel by Frank Herbert')).toBeNull();
    expect(await ask('novel by Frank Herbert', 'Dune')).not.toBeNull();
  });

  it('remembers a title the same way in both scripts', () => {
    expect(titleKey('Задужбина')).toBe('zaduzbina');
    expect(titleKey(' Zadužbina! ')).toBe('zaduzbina');
  });
});

describe('mentionsIn', () => {
  it('reads the title in brackets, on either side', () => {
    expect(
      mentionsIn(
        'Marooned in Realtime (1986) <span class="searchmatch">Пламен</span> над понором (A Fire upon the Deep, 1992) A Deepness in the Sky (1999)',
        'plamen nad ponorom',
      ),
    ).toEqual([{ original: 'A Fire upon the Deep', year: 1992, names: [] }]);
    expect(
      mentionsIn(
        '1997. Roman: Kim Stanley Robinson, Blue Mars (Plavi Mars) Novela: George',
        'plavi mars',
      ),
    ).toEqual([{ original: 'Blue Mars', year: null, names: ['Kim Stanley Robinson'] }]);
    expect(mentionsIn('роман Ловац у житу (енгл. The Catcher in the Rye)', 'lovac u žitu')).toEqual(
      [{ original: 'The Catcher in the Rye', year: null, names: [] }],
    );
  });

  it('takes the author before the title and the year after it', () => {
    const text =
      'teraformiranju Marsa - Kim Stanley Robinson, Crveni Mars 1992. Zeleni Mars 1993. Plavi Mars 1995. Mars, [1]';
    expect(mentionsIn(text, 'crveni mars')).toEqual([
      { original: null, year: 1992, names: ['Kim Stanley Robinson'] },
    ]);
    expect(mentionsIn(text, 'Plavi Mars')).toEqual([
      { original: null, year: 1995, names: ['Kim Stanley Robinson'] },
    ]);
  });

  it('leaves out mentions that say nothing', () => {
    expect(mentionsIn('trilogija o Marsu (Crveni Mars, Zeleni Mars)', 'crveni mars')).toEqual([]);
    expect(mentionsIn('na Crveni Marsovac 1992', 'crveni mars')).toEqual([]);
    // a kind of work in brackets is no title
    expect(mentionsIn('Црвени Марс (роман) је', 'crveni mars')).toEqual([]);
    expect(mentionsIn('Crveni Mars (naučnofantastični film)', 'crveni mars')).toEqual([]);
    expect(mentionsIn('Црвени Марс (1992), Зелени Марс', 'crveni mars')).toEqual([]);
  });
});

describe('askWikipedia', () => {
  it('asks two Wikipedias at a time, in the scripts they are written in', async () => {
    const asked: string[] = [];
    const ask = (async (host: string, params: Record<string, string>) => {
      asked.push(`${host} ${params['srsearch']}`);
      return { query: { search: [{ snippet: 'Crveni Mars (Red Mars)' }] } };
    }) as AskWikimedia;
    expect(await askWikipedia(ask, 'Crveni "Mars"', 0)).toHaveLength(2);
    expect(asked).toEqual([
      'sr.wikipedia.org "crveni mars" OR "црвени марс"',
      'hr.wikipedia.org "crveni mars"',
    ]);
  });
});

describe('wikimedia', () => {
  it('says whose site is asking and stays quiet when it is told to wait', async () => {
    const agents: (string | undefined)[] = [];
    const refusing = (async (_url: string, init?: RequestInit) => {
      agents.push((init?.headers as Record<string, string>)['User-Agent']);
      return new Response('', { status: 429, headers: { 'Retry-After': '30' } });
    }) as unknown as Fetch;
    const ask = wikimedia(refusing, 'https://books.example');
    await expect(ask('www.wikidata.org', {})).rejects.toThrow('429');
    await expect(ask('sr.wikipedia.org', {})).rejects.toThrow('wait');
    expect(agents).toEqual(['BuildBookz/1.0 (https://books.example)']);
  });
});
