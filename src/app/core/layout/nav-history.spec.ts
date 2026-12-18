import { currentSection, isBookPage, pageName, sectionOf } from './nav-history';

describe('NavHistory helpers', () => {
  it('finds the menu item of a page', () => {
    expect(sectionOf('/', 'ana')).toBe('/');
    expect(sectionOf('/library?tab=wishlist', 'ana')).toBe('/library');
    expect(sectionOf('/books/add', 'ana')).toBe('/books');
    expect(sectionOf('/messages/marko', 'ana')).toBe('/messages');
    expect(sectionOf('/u/ana', 'ana')).toBe('/profile');
    expect(sectionOf('/u/marko', 'ana')).toBe('/people');
    expect(sectionOf('/u/ana', null)).toBe('/people');
    expect(sectionOf('/search?q=dina', 'ana')).toBeNull();
  });

  it('tells a book page from the catalogue and "Add a book"', () => {
    expect(isBookPage('/books/dune')).toBe(true);
    expect(isBookPage('/books/dune?tab=owners')).toBe(true);
    expect(isBookPage('/books')).toBe(false);
    expect(isBookPage('/books/add')).toBe(false);
  });

  it('keeps the menu item a book page was opened from', () => {
    const library = { url: '/library?tab=read', title: 'Moja biblioteka', section: '/library' };
    expect(currentSection('/books/dune', library, 'ana')).toBe('/library');
    // library → book → book: the second book was opened from the first, which kept "My library"
    const book = { url: '/books/dune', title: 'Dina', section: '/library' };
    expect(currentSection('/books/solaris', book, 'ana')).toBe('/library');
    const search = { url: '/search?q=lem', title: 'Pretraga', section: null };
    expect(currentSection('/books/solaris', search, 'ana')).toBeNull();
    // opened directly (no page before it): the catalogue
    expect(currentSection('/books/dune', null, 'ana')).toBe('/books');
    expect(currentSection('/library', book, 'ana')).toBe('/library');
  });

  it('names a page by its title without the site name', () => {
    expect(pageName('Moja biblioteka · BuildBookz')).toBe('Moja biblioteka');
    expect(pageName('Ana Petrović (@ana.cita) · BuildBookz')).toBe('Ana Petrović');
    expect(pageName('Dina · BuildBookz')).toBe('Dina');
    expect(pageName('BuildBookz')).toBe('Početna');
    expect(pageName('')).toBe('Početna');
  });
});
