import { registerSerbianLatinPlurals } from '../../core/i18n/locale-data';
import { daysAgo } from './days-ago';

describe('daysAgo', () => {
  const now = new Date(2026, 11, 20, 9, 30);
  const at = (day: number, hour = 12) => new Date(2026, 11, day, hour).toISOString();

  beforeAll(() => registerSerbianLatinPlurals());

  it('counts calendar days, not hours', () => {
    expect(daysAgo(at(20, 1), 'sr-Latn', now)).toBe('danas');
    expect(daysAgo(at(19, 23), 'sr-Latn', now)).toBe('juče');
    expect(daysAgo(at(17), 'sr-Latn', now)).toBe('pre 3 dana');
    expect(daysAgo(at(19), 'en', now)).toBe('yesterday');
    expect(daysAgo(at(15), 'en', now)).toBe('5 days ago');
  });

  it('shows the date after a week', () => {
    expect(daysAgo(at(13), 'en', now)).toBe('7 days ago');
    expect(daysAgo(at(12), 'en', now)).toBe('Dec 12, 2026');
  });

  it('takes a moment ahead of the clock as today', () => {
    expect(daysAgo(at(21, 1), 'en', now)).toBe('today');
  });
});
