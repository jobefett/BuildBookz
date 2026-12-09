import { Plural, getLocalePluralCase } from '@angular/common';

import { langFromLocale } from './locale';
import { registerSerbianLatinPlurals } from './locale-data';

describe('Serbian (Latin) locale', () => {
  it('uses the Serbian plural rules: one / few / other', () => {
    registerSerbianLatinPlurals();
    const plural = getLocalePluralCase('sr-Latn');
    expect([1, 21].map(plural)).toEqual([Plural.One, Plural.One]);
    expect([2, 4, 22].map(plural)).toEqual([Plural.Few, Plural.Few, Plural.Few]);
    expect([5, 11, 12, 14].map(plural)).toEqual([
      Plural.Other,
      Plural.Other,
      Plural.Other,
      Plural.Other,
    ]);
  });

  it('maps locale ids to URL languages', () => {
    expect(langFromLocale('sr-Latn')).toBe('sr');
    expect(langFromLocale('en')).toBe('en');
    expect(langFromLocale('en-US')).toBe('en');
  });
});
