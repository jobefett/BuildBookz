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
    expect(host.querySelectorAll('.track > span > img')).toHaveLength(places.length);
  });

  it('draws a book without a cover like the lists do otherwise', async () => {
    const host = await render([cover(1), null]);
    const places = [...host.querySelectorAll<HTMLElement>('.track > span')];
    const drawn = places.find((place) => !place.querySelector('img'));
    expect(drawn?.querySelector('bb-drawn-cover b')?.textContent).toBe('Book 1');
    expect(drawn?.querySelector('.author')?.textContent).toBe('Author 1');
    expect(drawn?.querySelector('svg')).not.toBeNull();
    expect(host.getAttribute('aria-hidden')).toBe('true');
  });

  /** The browser of the unit tests loads no images: says that this one has arrived. */
  function arrive(image: HTMLImageElement, width = 180) {
    Object.defineProperty(image, 'naturalWidth', { value: width });
    image.dispatchEvent(new Event('load'));
  }

  it('keeps an image transparent until it has loaded, then lets it fade in', async () => {
    const host = await render(Array.from({ length: 6 }, (_, i) => cover(i)));
    const [first, second, third] = host.querySelectorAll('img');
    expect(host.querySelectorAll('img:not(.waiting)')).toHaveLength(0);
    arrive(first);
    expect(first.classList).not.toContain('waiting');
    expect(second.classList).toContain('waiting');
    // 1×1 is Open Library's "no cover": the drawn one stays
    arrive(third, 1);
    expect(third.classList).toContain('waiting');
  });

  it('shows an image at once that was shown before during the visit', async () => {
    const before = await render(Array.from({ length: 6 }, (_, i) => cover(i)));
    const url = before.querySelector('img')!.src;
    arrive(before.querySelector('img')!);
    const again = TestBed.createComponent(CoverWall);
    again.componentRef.setInput('books', [
      { id: 'b', title: 'Book', authors: ['Author'], cover_url: cover(0) },
    ]);
    await again.whenStable();
    const image = (again.nativeElement as HTMLElement).querySelector('img')!;
    expect(image.src).toBe(url);
    expect(image.classList).not.toContain('waiting');
  });
});
