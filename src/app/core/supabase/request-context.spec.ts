import { langPrefix, safeRedirectPath } from './request-context';

describe('redirect helpers', () => {
  it('only allows paths on this site', () => {
    expect(safeRedirectPath('/sr/', '/')).toBe('/sr/');
    expect(safeRedirectPath('/en/u/ana', '/')).toBe('/en/u/ana');
    expect(safeRedirectPath('/', '/x')).toBe('/');
    for (const bad of [
      '//evil.example',
      '/\\evil.example',
      '/\t/evil.example',
      '/\n/evil.example',
      'https://evil.example',
      'sr/',
      '',
      null,
      42,
    ]) {
      expect(safeRedirectPath(bad, '/fallback'), String(bad)).toBe('/fallback');
    }
  });

  it('finds the language prefix of a path', () => {
    expect(langPrefix('/sr/')).toBe('/sr');
    expect(langPrefix('/en/u/ana')).toBe('/en');
    expect(langPrefix('/en')).toBe('/en');
    expect(langPrefix('/')).toBe('');
    expect(langPrefix('/english/')).toBe('');
  });
});
