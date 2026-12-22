import { editionLine, editionName, languageName } from './edition-name';

describe('edition names', () => {
  it('names publisher and year, and says when the publisher is not known', () => {
    expect(editionLine({ publisher: 'Berkley', published_year: 1978 })).toBe('Berkley, 1978');
    expect(editionLine({ publisher: null, published_year: 1978 })).toBe('1978');
    expect(editionLine({ publisher: null, published_year: null })).toBeNull();
    expect(editionName({ publisher: null, published_year: 1978 })).toBe(
      'Izdavač nije naveden, 1978',
    );
  });

  it('names languages in the language of the site', () => {
    expect(languageName('en', 'sr-Latn')).toBe('engleski');
    expect(languageName('sr', 'en')).toBe('Serbian');
    expect(languageName('cnr', 'sr-Latn')).toBe('crnogorski');
    expect(languageName('qzz', 'en')).toBeNull();
    expect(languageName(null, 'en')).toBeNull();
  });
});
