import { TestBed } from '@angular/core/testing';

import { CoverWall } from './cover-wall';

describe('CoverWall', () => {
  async function render(covers: (string | null)[]) {
    await TestBed.configureTestingModule({ imports: [CoverWall] }).compileComponents();
    const fixture = TestBed.createComponent(CoverWall);
    fixture.componentRef.setInput(
      'books',
      covers.map((cover_url, i) => ({
        id: `b${i}`,
        title: `Book ${i}`,
        authors: [`Author ${i}`],
        cover_url,
      })),
    );
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }
  const cover = (i: number) => `https://covers.openlibrary.org/b/id/${i}-L.jpg`;

  it('leaves books without a cover out when there are enough others', async () => {
    const host = await render([...Array.from({ length: 6 }, (_, i) => cover(i)), null]);
    const places = host.querySelectorAll('.track > span');
    expect(places.length).toBeGreaterThan(0);
    expect(host.querySelectorAll('img')).toHaveLength(places.length);
  });

  it('shows the title and the author of a book without a cover otherwise', async () => {
    const host = await render([cover(1), null]);
    const places = [...host.querySelectorAll<HTMLElement>('.track > span')];
    const drawn = places.find((place) => !place.querySelector('img'));
    expect(drawn?.dataset).toMatchObject({ title: 'Book 1', author: 'Author 1' });
    expect(host.getAttribute('aria-hidden')).toBe('true');
  });
});
