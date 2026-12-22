import AxeBuilder from '@axe-core/playwright';
import { type Page, expect, test } from '@playwright/test';

import { chooseLater, openHydrated, shelve, signIn, stubLookup } from './support';

async function axe(page: Page, part = 'bb-edition-dialog') {
  const result = await new AxeBuilder({ page })
    .include(part)
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(result.violations).toEqual([]);
}

/** What Open Library would list for Dune. */
const PRINTED = [
  ...[
    { id: 'OL22597282M', title: 'Dune', language: 'en', publisher: 'Ace Books', year: 1987 },
    { id: 'OL1000001M', title: 'Der Wüstenplanet', language: 'de', publisher: 'Heyne', year: 2016 },
  ].map((edition) => ({ ...edition, pages: 535, isbn13: null, cover_url: null })),
];

test('a book page says which edition it is, and who has another one', async ({ page }) => {
  await page.goto('/sr/books/dune');
  const main = page.getByRole('main');
  await expect(main).toContainText('Prvi put objavljeno 1965, poznato i kao Dune');
  await expect(main).toContainText('Ovo izdanje: Laguna, 2012, srpski, 712 str.');
  // choosing among all printed editions needs an account
  await expect(main.getByRole('button', { name: 'Sva izdanja' })).toHaveCount(0);

  await openHydrated(page, '/sr/books/dune-1978');
  await expect(main).toContainText('Ovo izdanje: Berkley, 1978, engleski');
  await expect(main).toContainText('Serijal: Dune (1)');
  // ratings and reviews belong to the book
  await expect(page.getByText('3 ocene, za sva izdanja', { exact: true })).toBeVisible();
  await page.getByRole('tab', { name: /Ko je ima/ }).click();
  const panel = page.getByRole('tabpanel');
  await expect(panel.getByRole('heading', { name: 'Ovo izdanje' })).toBeVisible();
  await expect(panel.getByRole('heading', { name: 'Druga izdanja' })).toBeVisible();
  await expect(panel.getByRole('link', { name: /Laguna, 2012, srpski/ }).first()).toBeVisible();
  const others = page.getByRole('list', { name: 'Druga izdanja na sajtu' });
  await others.getByRole('link', { name: /Dina/ }).first().click();
  await expect(page).toHaveURL(/\/sr\/books\/dune$/);
});

test('a reader leaves the edition for later, then chooses it', async ({ page, isMobile }) => {
  // jelena is the only reader without Dune whom no other test signs out; one project is enough
  test.skip(isMobile, 'desktop only');
  await stubLookup(page, { editions: () => ({ editions: PRINTED }) });
  await signIn(page, 'jelena@example.test');
  // an interrupted run may have left either edition on the shelf
  for (const slug of ['dune', 'dune-1978']) {
    await openHydrated(page, `/sr/books/${slug}`);
    await expect(page.getByRole('radiogroup', { name: 'Tvoja ocena' })).toBeVisible();
    const remove = page.getByRole('button', { name: 'Ukloni', exact: true });
    if (!(await remove.isVisible())) continue;
    await remove.click();
    await page.getByRole('dialog').getByRole('button', { name: 'Ukloni' }).click();
    await expect(remove).toHaveCount(0);
  }

  await page.getByRole('button', { name: 'Dodaj u biblioteku' }).click();
  const ask = page.getByRole('dialog', { name: 'Koje izdanje imaš?' });
  await expect(ask.getByRole('listitem')).toHaveCount(4);
  await expect(ask.getByRole('listitem').first()).toContainText('Berkley, 1978');
  await axe(page);
  await ask.getByRole('button', { name: /^nemački/ }).click();
  await expect(ask.getByRole('listitem')).toHaveText([/Heyne, 2016/]);
  await chooseLater(page);
  await expect(page.getByText('U tvojoj biblioteci', { exact: true })).toBeVisible();

  // the library keeps a list of such books
  await openHydrated(page, '/sr/library');
  await page.locator('summary', { hasText: 'Izdanje još nije izabrano' }).click();
  await page.getByRole('button', { name: /Izaberi izdanje.*Dune/ }).click();
  const change = page.getByRole('dialog', { name: 'Koje izdanje je tvoje?' });
  await change.getByRole('button', { name: /Ovo je moje.*Laguna, 2012/ }).click();
  await expect(page.getByText(/Tvoj primerak je sada: Dina, Laguna, 2012\./)).toBeVisible();
  await expect(page.getByRole('button', { name: /Izaberi izdanje.*Dune/ })).toHaveCount(0);

  await openHydrated(page, '/sr/books/dune');
  await expect(page.getByText('U tvojoj biblioteci', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Promeni izdanje' })).toBeVisible();
  await openHydrated(page, '/sr/books/dune-1978');
  await expect(page.getByText(/Imaš drugo izdanje:/)).toContainText('Laguna, 2012');
  await expect(page.getByRole('button', { name: 'Dodaj i ovo izdanje' })).toBeVisible();
  await shelve(page, 'dune', 'none');
});

test('a reader describes an edition no source has', async ({ page }) => {
  const sent: Record<string, unknown>[] = [];
  await stubLookup(page, {
    search: () => ({
      results: [
        {
          ...{ id: 'OL46125W', work: 'OL46125W', title: 'Foundation', authors: ['Isaac Asimov'] },
          ...{ year: null, publisher: null, isbn13: null, language: null, cover_url: null },
          ...{ first_year: 1951, original_title: null, editions: 101, exact: false },
          ...{ slug: null, book_id: null, story_id: null },
          known_as: 'Zadužbina',
        },
      ],
      hasMore: false,
    }),
    editions: () => ({
      editions: PRINTED.map((edition) => ({
        ...edition,
        cover_url: `https://covers.openlibrary.org/b/id/${edition.year}-L.jpg`,
      })),
    }),
    isbn: () => ({
      match: 'other',
      edition: {
        id: 'OL2M',
        book_id: null,
        title: 'Igra prestola',
        publisher: 'Laguna',
        year: 2020,
      },
    }),
    add_edition: (body) => {
      sent.push(body);
      return {};
    },
  });
  // ana.cita is signed out everywhere by another test
  await signIn(page, 'milica@example.test');
  await openHydrated(page, '/sr/books/add?q=zadu%C5%BEbina%20asimov');
  await expect(page.getByText('Našli smo je po naslovu „Zadužbina“.')).toBeVisible();
  await page.getByRole('button', { name: 'dodaj svoje' }).click();

  const dialog = page.getByRole('dialog', { name: 'Dodaj svoje izdanje' });
  await expect(dialog.getByLabel('Naslov na koricama')).toHaveValue('Zadužbina');
  await expect(dialog.getByLabel(/^ISBN/)).toBeFocused();
  await dialog.getByLabel(/^ISBN/).fill('9788652139699');
  await expect(
    dialog.getByText(/pripada drugoj knjizi: Igra prestola, Laguna, 2020/),
  ).toBeVisible();
  await axe(page);
  await dialog.getByLabel(/^ISBN/).fill('');
  await dialog.getByLabel('Izdavač').fill('Polaris');
  await dialog.getByLabel('Godina izdanja').fill('19');
  await dialog.getByRole('button', { name: 'Dodaj na moju policu' }).click();
  await expect(dialog.getByText('Proveri godinu izdanja.')).toBeVisible();
  expect(sent).toEqual([]);
  await dialog.getByLabel('Godina izdanja').fill('1991');
  // the cover of another edition, cut by this title; the keyboard moves between them
  await dialog.getByRole('radio', { name: 'Bez slike' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(dialog.getByRole('radio', { name: 'Ace Books, 1987' })).toBeChecked();
  await expect(dialog.locator('.preview .cut b')).toHaveText('Zadužbina');
  await dialog.getByRole('button', { name: 'Dodaj na moju policu' }).click();
  await expect.poll(() => sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({
    base: { id: 'OL46125W' },
    ...{ title: 'Zadužbina', publisher: 'Polaris', year: 1991, language: 'sr' },
    cover_of: { id: 'OL22597282M' },
  });
  // the stub stored nothing: the dialog says so and keeps what was typed
  await expect(dialog.getByRole('alert')).toContainText('Nije uspelo');
  await expect(dialog.getByLabel('Izdavač')).toHaveValue('Polaris');
});

test('a title nobody can place offers the books of the author it is named with', async ({
  page,
}) => {
  const book = {
    ...{ id: 'OL3W', work: 'OL3W', title: 'The Dispossessed', authors: ['Ursula K. Le Guin'] },
    ...{ year: null, publisher: null, isbn13: null, language: null, cover_url: null },
    ...{ first_year: 1974, original_title: null, editions: 75, exact: false },
    ...{ slug: null, book_id: null, story_id: null, known_as: null },
  };
  await stubLookup(page, {
    search: () => ({ results: [], maybe: [book], hasMore: false }),
    editions: () => ({ editions: PRINTED }),
  });
  await signIn(page, 'milica@example.test');
  await openHydrated(page, '/sr/books/add');
  await page.getByRole('searchbox', { name: 'Naslov, autor ili ISBN' }).fill('čovek praznih šaka');
  const outside = page.getByRole('region', { name: 'Izvan našeg sajta' });
  await expect(outside).toContainText('ali se pominje uz ime Ursula K. Le Guin');
  await expect(outside).not.toContainText('Nismo našli ništa');
  await axe(page, '.outside');

  // the typed title waits in the reader's own edition
  await outside.getByRole('button', { name: /^Sva izdanja/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Sva izdanja' });
  await dialog
    .getByRole('button', { name: /Dodaj svoje izdanje|dodaj svoje/ })
    .first()
    .click();
  await expect(page.getByRole('dialog').getByLabel('Naslov na koricama')).toHaveValue(
    'Čovek praznih šaka',
  );
});

test('the results of the last search do not stay next to those of a new one', async ({ page }) => {
  const hit = (id: string, title: string) => ({
    ...{ id, work: id, title, authors: ['Somebody'], year: null, publisher: null, isbn13: null },
    ...{ language: null, cover_url: null, first_year: 1990, original_title: null, editions: 3 },
    ...{ exact: false, slug: null, book_id: null, story_id: null, known_as: null },
  });
  let answer = () => undefined as void;
  const slow = new Promise<void>((resolve) => (answer = resolve));
  await page.route('**/functions/v1/lookup-book', async (route) => {
    const { query } = route.request().postDataJSON() as { query?: string };
    if (query === 'dina') await slow;
    const results = [query === 'dina' ? hit('OL8W', 'Dina druga') : hit('OL7W', 'Prva knjiga')];
    await route.fulfill({
      json: { results, hasMore: false },
      headers: { 'access-control-allow-origin': '*' },
    });
  });
  await signIn(page, 'milica@example.test');
  await openHydrated(page, '/sr/books/add');
  const search = page.getByRole('searchbox', { name: 'Naslov, autor ili ISBN' });
  const outside = page.getByRole('region', { name: 'Izvan našeg sajta' });
  await search.fill('prva');
  await expect(outside.getByRole('button', { name: 'Prva knjiga', exact: true })).toBeVisible();

  // our catalogue answers at once; Open Library is still being asked, and the page says so
  await search.fill('dina');
  const ours = page.getByRole('region', { name: 'Već u katalogu' });
  await expect(ours.getByRole('link', { name: 'Dina', exact: true })).toBeVisible();
  await expect(outside).toContainText('Tražimo i u Open Library…');
  await expect(outside.getByText('Učitavanje…')).toBeAttached();
  await expect(outside.getByRole('listitem')).toHaveCount(0);
  answer();
  await expect(outside.getByRole('button', { name: 'Dina druga', exact: true })).toBeVisible();
  await expect(outside).not.toContainText('Tražimo i u');
});

test('words on a cover over the picture of another edition stay on it', async ({ page }) => {
  // the seed has no pictures, so these books get one on their way to the page
  const picture = 'https://covers.openlibrary.org/b/id/424242-L.jpg';
  await page.route('https://covers.openlibrary.org/**', (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="60"><rect width="40" height="60" fill="#a33"/></svg>',
    }),
  );
  await page.route('**/rest/v1/book_cards?*', async (route) => {
    const response = await route.fetch();
    const books = (await response.json()) as { drawn: object | null }[];
    const json = books.map((book, index) => ({
      ...book,
      drawn: { ...book.drawn, cover: picture, cut: index % 2 === 1 },
    }));
    await route.fulfill({ response, json });
  });
  await openHydrated(page, '/sr/books');
  // another order is asked for by the browser, not by the server
  await page.getByRole('combobox', { name: 'Redosled' }).selectOption({ label: 'Po naslovu' });
  for (const kind of ['.veiled', '.cut']) {
    const covers = page.locator(`main bb-book-gallery ${kind}`);
    await expect(covers.first()).toBeVisible();
    await expect(covers.first().locator('img.other')).toHaveJSProperty('complete', true);
    const places = await covers.evaluateAll((all) =>
      all.map((cover) => {
        const box = cover.getBoundingClientRect();
        const place = (selector: string) => {
          const part = cover.querySelector(selector)!.getBoundingClientRect();
          return [part.top, part.bottom].map((y) => (y - box.top) / box.height);
        };
        return { title: place('b'), author: place('.author') };
      }),
    );
    expect(places.length).toBeGreaterThan(3);
    for (const { title, author } of places) {
      // over the shade the title stands at the top, under a cut in the lower half
      if (kind === '.veiled') expect(title[0]).toBeLessThan(0.3);
      else expect(title[0]).toBeGreaterThan(0.4);
      expect(author[0]).toBeGreaterThanOrEqual(title[1] - 0.01);
      expect(author[1]).toBeLessThan(1);
    }
  }
});

test('looking at a book nobody has here stores nothing', async ({ page }) => {
  const asked: string[] = [];
  const hit = {
    ...{ id: 'OL2W', work: 'OL2W', title: 'Red Mars', authors: ['Kim Stanley Robinson'] },
    ...{ year: null, publisher: null, isbn13: null, language: null, cover_url: null },
    ...{ first_year: 1992, original_title: null, editions: 37, exact: false },
    ...{ slug: null, book_id: null, story_id: null, known_as: 'Crveni mars' },
  };
  await page.route('https://covers.openlibrary.org/**', (route) => route.abort());
  await stubLookup(page, {
    search: ({ query }) => ({ results: query === 'crveni mars' ? [hit] : [], hasMore: false }),
    preview: () => {
      asked.push('preview');
      return {
        book: { cover_url: null, genres: ['science_fiction'], description: 'The red planet.' },
      };
    },
    import: () => {
      asked.push('import');
      return {};
    },
    editions: () => ({ editions: PRINTED }),
  });
  await signIn(page, 'milica@example.test');
  await openHydrated(page, '/sr/books/add');
  const search = page.getByRole('searchbox', { name: 'Naslov, autor ili ISBN' });
  const outside = page.getByRole('region', { name: 'Izvan našeg sajta' });

  // a title nobody knows: the part from outside the site is there and says so
  await search.fill('crvena zvezda marsa');
  await expect(outside).toContainText('Nismo našli ništa za „crvena zvezda marsa“.');
  await search.fill('crveni mars');
  await expect(outside).toContainText('Našli smo je po naslovu „Crveni mars“.');
  await expect(page.getByText('Tražiš „crvena zvezda marsa“?')).toBeVisible();

  await outside.getByRole('button', { name: 'Red Mars', exact: true }).click();
  const info = page.getByRole('dialog', { name: 'Red Mars' });
  // the description is mostly in another language: it waits to be opened
  await expect(info.getByText('The red planet.')).toBeHidden();
  await info.getByText('Originalni opis').click();
  await expect(info.getByText('The red planet.')).toBeVisible();
  await expect(info).toContainText('Prvi put objavljeno 1992. 37 izdanja u Open Library.');
  const result = await new AxeBuilder({ page })
    .include('app-book-info-dialog')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(result.violations).toEqual([]);
  await info.getByRole('button', { name: 'Zatvori' }).click();
  await expect(info).toHaveCount(0);
  await expect(page).toHaveURL(/\/sr\/books\/add\?q=crveni%20mars$/);
  expect(asked).toEqual(['preview']);

  // its buttons do the same as those next to the result
  await outside.getByRole('button', { name: 'Red Mars', exact: true }).click();
  await info.getByRole('button', { name: 'U biblioteku' }).click();
  const ask = page.getByRole('dialog', { name: 'Koje izdanje imaš?' });
  await expect(ask.getByRole('listitem')).toHaveCount(2);
  expect(asked).not.toContain('import');
});
