import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { MiniShelf } from './mini-shelf';

describe('MiniShelf', () => {
  const book = (id: string) => ({
    id,
    slug: id,
    title: `Title ${id}`,
    authors: ['Ana Autor'],
    cover_url: null,
    pages: 300,
  });

  async function render() {
    await TestBed.configureTestingModule({
      imports: [MiniShelf],
      providers: [provideRouter([])],
    }).compileComponents();
    const fixture = TestBed.createComponent(MiniShelf);
    fixture.componentRef.setInput('books', [book('a'), book('b'), book('c')]);
    fixture.componentRef.setInput('label', 'Polica, Ana');
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    document.body.append(host);
    return { fixture, host, links: [...host.querySelectorAll('a')] };
  }

  it('is one stop for the Tab key; the arrow keys move along it', async () => {
    const { fixture, host, links } = await render();
    const stops = () => links.map((link) => link.getAttribute('tabindex'));
    expect(stops()).toEqual(['0', '-1', '-1']);

    links[0].focus();
    links[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    await fixture.whenStable();
    expect(document.activeElement).toBe(links[2]);
    expect(stops()).toEqual(['-1', '-1', '0']);

    links[2].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(document.activeElement).toBe(links[2]);
    host.remove();
  });

  it('keeps shared books in full colour and says which they are', async () => {
    const { fixture, host } = await render();
    fixture.componentRef.setInput('books', [
      { ...book('a'), shared: true },
      { ...book('b'), shared: false },
    ]);
    await fixture.whenStable();
    const places = [...host.querySelectorAll('li')];
    expect(places.map((place) => place.classList.contains('dim'))).toEqual([false, true]);
    expect(places.map((place) => place.querySelector('.sr-only')?.textContent)).toEqual([
      'Title a, Ana Autor, zajednička knjiga',
      'Title b, Ana Autor',
    ]);
    host.remove();
  });

  it('names the shelf and its books', async () => {
    const { host, links } = await render();
    expect(host.querySelector('ul')?.getAttribute('aria-label')).toBe('Polica, Ana');
    expect(links[0].querySelector('.sr-only')?.textContent).toBe('Title a, Ana Autor');
    host.remove();
  });
});
