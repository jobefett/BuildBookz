import { describe, expect, it } from 'vitest';

import {
  type AskWikimedia,
  amongWorksBy,
  askWikipedia,
  likeness,
  mentionsIn,
  namedAlike,
  namedSo,
  titleKey,
  typedKey,
  wikimedia,
  withAccents,
  writerAmong,
} from './titles.ts';
import type { Fetch } from './sources.ts';

interface Item {
  /** The English label. */
  label?: string;
  about?: string;
  /** Names in other languages. */
  names?: string[];
  /** Ids of its author and of what it was made from, and its work in Open Library. */
  author?: string;
  source?: string;
  edition?: string;
  work?: string;
}

const claim = (value: unknown) => [{ mainsnak: { datavalue: { value } } }];

/** Wikidata with these items; a search finds those in `found`, in this order. */
function wikidata(items: Record<string, Item>, found: string[]) {
  const searches: string[] = [];
  const ask = (async (_host: string, params: Record<string, string>) => {
    if (params['action'] === 'query') {
      searches.push(params['gsrsearch']);
      const pages = found.map((id, index) => ({
        title: id,
        index,
        entityterms: { description: [items[id].about ?? ''] },
      }));
      return { query: { pages } };
    }
    const entities = params['ids'].split('|').map((id) => {
      const { label, about, names = [], author, source, edition, work } = items[id] ?? {};
      return [
        id,
        {
          labels: {
            ...(label ? { en: { value: label } } : {}),
            ...(names[0] ? { sr: { value: names[0] } } : {}),
          },
          aliases: { hr: names.slice(1).map((value) => ({ value })) },
          descriptions: about ? { en: { value: about } } : {},
          claims: {
            ...(author ? { P50: claim({ id: author }) } : {}),
            ...(edition ? { P629: claim({ id: edition }) } : {}),
            ...(source ? { P144: claim({ id: source }) } : {}),
            ...(work ? { P648: claim(work) } : {}),
          },
        },
      ];
    });
    return { entities: Object.fromEntries(entities) };
  }) as AskWikimedia;
  return { ask, searches };
}

const ASIMOV = { label: 'Isaac Asimov', about: 'American writer (1920–1992)' };
const HARRIS = { label: 'Thomas Harris', about: 'American novelist' };

describe('withAccents', () => {
  /** A Wikipedia that has these words in its articles, each as often as it is listed. */
  function speller(text: string[]) {
    const asked: string[] = [];
    const ask = (async (host: string, params: Record<string, string>) => {
      asked.push(params['srsearch']);
      expect(host).toBe('sh.wikipedia.org');
      const forms = params['srsearch'].split(' OR ');
      const search = text
        .filter((word) => forms.includes(word) || word === 'Човек')
        .map((word) => ({ snippet: `… <span class="searchmatch">${word}</span> …` }));
      return { query: { search } };
    }) as AskWikimedia;
    return { ask, asked };
  }

  it('writes every word as articles write it', async () => {
    const { ask, asked } = speller(['čovek', 'praznih', 'šaka', 'šaka', 'saka']);
    expect(await withAccents(ask, 'Covek praznih saka')).toBe('čovek praznih šaka');
    expect(asked).toEqual(['covek OR čovek OR ćovek', 'praznih OR pražnih', 'saka OR šaka']);
    // words found once are not asked for again while the title is typed on
    expect(await withAccents(ask, 'covek saka')).toBe('čovek šaka');
    expect(asked).toHaveLength(3);
  });

  it('knows "dj" and "d" for "đ" and reads Cyrillic articles', async () => {
    expect(await withAccents(speller(['gospođa']).ask, 'gospodja')).toBe('gospođa');
    expect(await withAccents(speller(['anđeosko']).ask, 'andeosko')).toBe('anđeosko');
    expect(await withAccents(speller(['Човек']).ask, 'covek')).toBe('čovek');
  });

  it('says nothing when nothing changes', async () => {
    expect(await withAccents(speller([]).ask, 'baskervilovih saga')).toBeNull();
    const foreign = (async () => ({
      query: { search: [{ snippet: '<span class="searchmatch">Kristó</span>' }] },
    })) as AskWikimedia;
    expect(await withAccents(foreign, 'monte kristo')).toBeNull();
    // letters that never lose an accent, and Cyrillic, are not asked for
    const { ask, asked } = speller([]);
    expect(await withAccents(ask, 'plamen nad ponorom')).toBeNull();
    expect(await withAccents(ask, 'Човек празних шака')).toBeNull();
    expect(asked).toEqual([]);
  });

  it('keeps a real word of a title that has accents elsewhere', async () => {
    const { ask } = speller(['što', 'što', 'sto', 'šaka']);
    expect(await withAccents(ask, 'sto godina samoće')).toBeNull();
    expect(await withAccents(ask, 'čovek praznih saka')).toBe('čovek praznih šaka');
  });

  it('asks no more than the search takes', async () => {
    const { ask, asked } = speller([]);
    await withAccents(ask, 'najcescecescescescijszczsc');
    expect(asked[0].length).toBeLessThan(300);
    expect(asked[0]).toMatch(/^najcescecescescescijszczsc OR /);
  });
});

describe('keys', () => {
  it('has one key for every spelling, and one for the title as typed', () => {
    const spelled = ['Gospođa Dalovej', 'gospodja dalovej', 'Gospoda Dalovej!', 'Госпођа Даловеј'];
    expect(new Set(spelled.map(titleKey))).toEqual(new Set(['gospoda dalovej']));
    expect(spelled.map(typedKey)).toEqual([
      'gospođa dalovej',
      'gospodja dalovej',
      'gospoda dalovej',
      'gospođa dalovej',
    ]);
  });
});

describe('namedSo', () => {
  it('takes the item called exactly so in any language and script', async () => {
    const { ask, searches } = wikidata(
      {
        Q1: { label: 'Foundation and Empire', names: ['Zadužbina i carstvo'], author: 'Q9' },
        Q2: {
          ...{ label: 'Foundation', names: ['Задужбина (роман)', 'Zaklada'] },
          ...{ author: 'Q9', work: 'OL46125W' },
        },
        Q9: ASIMOV,
      },
      ['Q1', 'Q2'],
    );
    const book = { original_title: 'Foundation', author: 'Isaac Asimov', work: 'OL46125W' };
    expect(await namedSo(ask, 'zaduzbina')).toEqual(book);
    expect(await namedSo(ask, 'Zaklada')).toEqual(book);
    expect(await namedSo(ask, 'carstvo')).toBeNull();
    expect(searches[0]).toMatch(/^"zaduzbina" OR "задузбина" haswbstatement:P50\|P144 /);
  });

  it('goes from a film to the book it was made from, but prefers the book', async () => {
    const film = {
      ...{ label: 'The Silence of the Lambs', about: '1991 film', names: ['Кад јагањци утихну'] },
      source: 'Q2',
    };
    const items = {
      Q1: film,
      Q2: { label: 'The Silence of the Lambs', author: 'Q9', work: 'OL1W' },
      Q3: { ...film, label: 'Another book', about: '1990 novel', source: undefined, author: 'Q9' },
      Q9: HARRIS,
    };
    expect(await namedSo(wikidata(items, ['Q1']).ask, 'kad jaganjci utihnu')).toEqual({
      original_title: 'The Silence of the Lambs',
      author: 'Thomas Harris',
      work: 'OL1W',
    });
    const both = await namedSo(wikidata(items, ['Q1', 'Q3']).ask, 'kad jaganjci utihnu');
    expect(both?.original_title).toBe('Another book');
  });

  it('stands an edition or a play for its book, and prefers one Open Library has', async () => {
    const names = ['Paklena pomorandža'];
    const items = {
      Q1: { label: 'Clockwork orange (theatre play)', names, author: 'Q9' },
      Q2: { label: 'A Clockwork Orange', names, author: 'Q9', work: 'OL1W' },
      Q3: { label: 'Pekelná pomaranč', names, author: 'Q9', edition: 'Q2' },
      Q9: HARRIS,
    };
    const book = { original_title: 'A Clockwork Orange', author: 'Thomas Harris', work: 'OL1W' };
    expect(await namedSo(wikidata(items, ['Q1', 'Q2']).ask, names[0])).toEqual(book);
    expect(await namedSo(wikidata(items, ['Q3']).ask, names[0])).toEqual(book);
  });

  it('knows nothing of works without an author or a title it can tell', async () => {
    const ask = (item: Item) => wikidata({ Q1: item, Q9: ASIMOV }, ['Q1']).ask;
    const names = ['Dina'];
    expect(await namedSo(ask({ label: 'Dune', names }), 'dina')).toBeNull();
    expect(await namedSo(ask({ names, author: 'Q9' }), 'dina')).toBeNull();
    // an id that is no work is left out
    const book = await namedSo(ask({ label: 'Dune', names, author: 'Q9', work: 'OL5M' }), 'dina');
    expect(book).toEqual({ original_title: 'Dune', author: 'Isaac Asimov', work: null });
  });

  it('remembers a title the same way in both scripts', () => {
    expect(titleKey('Задужбина')).toBe('zaduzbina');
    expect(titleKey(' Zadužbina! ')).toBe('zaduzbina');
  });
});

describe('titles that differ a little', () => {
  it('compares their words, whatever the dialect, order and small words', () => {
    for (const [a, b] of [
      ['Klanica pet', 'Klaonica pet'],
      ['Leva ruka tame', 'Lijeva ruka tame'],
      ['Kratka povest vremena', 'Kratka povijest vremena'],
      ['Čarobnjak iz Zemljomorja', 'Чаробњак Земљоморја'],
      ['Puška, mikrobi i čelik', 'Mikrobi, puške i čelik'],
      ['Devojka u vozu', 'Devojka iz voza'],
    ]) {
      expect(likeness(a, b)).toBe(1);
    }
    expect(likeness('Kraj detinjstva', 'Kraj leta')).toBe(0.5);
    expect(likeness('Zadužbina', 'Zadužbina i carstvo')).toBe(0.5);
    // short words have to be the same
    expect(likeness('Put', 'Rat')).toBe(0);
    expect(likeness('Rat', 'Rat')).toBe(1);
    expect(likeness('Odiseja 2001', 'Odiseja 2010')).toBe(0.5);
    expect(likeness('?', 'Rat')).toBe(0);
  });

  it('asks for them in both scripts and takes only a name with the same words', async () => {
    const { ask, searches } = wikidata(
      {
        Q1: { label: 'Slaughter', names: ['Klanica'], author: 'Q9' },
        Q2: { label: 'Slaughterhouse-Five', names: ['Klaonica pet'], author: 'Q9' },
        Q9: ASIMOV,
      },
      ['Q1', 'Q2'],
    );
    expect((await namedAlike(ask, 'Klanica pet'))?.original_title).toBe('Slaughterhouse-Five');
    expect(searches.map((search) => search.split(' haswb')[0])).toEqual([
      'klanica~2 pet',
      'кланица~2 пет',
    ]);
    expect(await namedAlike(ask, 'Klanica šest')).toBeNull();
    // one short word is like too many others
    expect(await namedAlike(ask, 'Put')).toBeNull();
    expect(searches).toHaveLength(4);
  });

  it('is less strict among the works of an author whose article names the title', async () => {
    const { ask, searches } = wikidata(
      { Q1: { label: 'Left Hand', names: ['Lijeva ruka mraka'], author: 'Q9' }, Q9: ASIMOV },
      ['Q1'],
    );
    expect(await namedAlike(ask, 'Leva ruka tame')).toBeNull();
    expect((await amongWorksBy(ask, ['Q9', 'Q8'], 'Leva ruka tame'))?.original_title).toBe(
      'Left Hand',
    );
    expect(searches.at(-1)).toContain('haswbstatement:P50=Q9|P50=Q8');
    expect(await amongWorksBy(ask, [], 'Leva ruka tame')).toBeNull();
  });

  it('names the first writer among the articles', async () => {
    const { ask } = wikidata(
      { Q1: { label: 'Gethen', about: 'fictional planet' }, Q2: ASIMOV, Q3: HARRIS },
      [],
    );
    expect(await writerAmong(ask, ['Q1', 'Q2', 'Q3'])).toBe('Isaac Asimov');
    expect(await writerAmong(ask, ['Q1'])).toBeNull();
    expect(await writerAmong(ask, [])).toBeNull();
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

  it('reads the year in brackets of its own', () => {
    expect(
      mentionsIn("(1952) Kraj detinjstva (Childhood's End) (1953)", 'kraj detinjstva'),
    ).toEqual([{ original: "Childhood's End", year: 1953, names: [] }]);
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
  it('asks the Wikipedias of the region, in the scripts they are written in', async () => {
    const asked: string[] = [];
    const ask = (async (host: string, params: Record<string, string>) => {
      asked.push(`${host} ${params['srsearch']}`);
      const article = (title: string, item: string) => ({
        ...{ index: 1, title },
        pageprops: { wikibase_item: item },
      });
      return {
        query: {
          search: [
            { title: 'Mars', snippet: 'crveni mars na nebu' },
            { title: 'Pisac', snippet: 'Crveni Mars (Red Mars)' },
            ...(host.startsWith('sr') ? [{ title: 'Drugi', snippet: '„Crveni Mars“' }] : []),
          ],
          pages: [article('Mars', 'Q1'), article('Drugi', 'Q3'), article('Pisac', 'Q2')],
        },
      };
    }) as AskWikimedia;
    const { mentions, about } = await askWikipedia(ask, 'Crveni "Mars"');
    expect(mentions.map(({ original }) => original)).toEqual(Array(4).fill('Red Mars'));
    // articles that name the title, not only its words; those in more languages first
    expect(about).toEqual(['Q2', 'Q3']);
    expect(asked).toEqual([
      'sr.wikipedia.org "crveni mars" OR "црвени марс"',
      'sh.wikipedia.org "crveni mars" OR "црвени марс"',
      'hr.wikipedia.org "crveni mars"',
      'bs.wikipedia.org "crveni mars"',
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

  it('asks once more when the search is busy for a moment', async () => {
    let times = 0;
    const busy = (async () => {
      times++;
      const error = { code: 'cirrussearch-too-busy-error' };
      return Response.json(times === 1 ? { error } : { query: 1 });
    }) as unknown as Fetch;
    expect(await wikimedia(busy, 'https://books.example')('www.wikidata.org', {})).toEqual({
      query: 1,
    });
    expect(times).toBe(2);
  });
});
