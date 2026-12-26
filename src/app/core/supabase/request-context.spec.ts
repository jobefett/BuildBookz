import { langPrefix, safeRedirectPath } from './request-context';

describe('redirect helpers', () => {
  it('only allows paths on this site', () => {
    expect(safeRedirectPath('/sr/', '/')).toBe('/sr/');
    expect(safeRedirectPath('/u/ana', '/')).toBe('/u/ana');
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
    expect(langPrefix('/sr/u/ana')).toBe('/sr');
    expect(langPrefix('/sr')).toBe('/sr');
    expect(langPrefix('/u/ana')).toBe('');
    expect(langPrefix('/')).toBe('');
    expect(langPrefix('/srpski/')).toBe('');
  });
});
