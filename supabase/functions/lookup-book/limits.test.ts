import { describe, expect, it, vi } from 'vitest';

import { RULES, type Use, secondsToWait } from './limits.ts';

describe('limits', () => {
  it('leave room for a collection entered in one go: a book every 15 seconds', () => {
    const perHour = (use: Use) =>
      Math.min(
        ...RULES[use].filter((r) => r.seconds <= 3600).map((r) => (r.most * 3600) / r.seconds),
      );
    expect(perHour('import')).toBeGreaterThanOrEqual(240);
    expect(perHour('editions')).toBeGreaterThanOrEqual(240);
    // several searches for one title
    expect(perHour('search')).toBeGreaterThanOrEqual(240 * 5);
  });

  it('hold for the whole site where something is stored', () => {
    for (const use of ['import', 'manual'] as const) {
      const site = RULES[use].map((rule) => rule.site ?? 0);
      expect(Math.max(...site)).toBeGreaterThan(Math.max(...RULES[use].map((rule) => rule.most)));
    }
  });

  it('are asked of the database with the rules of the use', async () => {
    const take = vi.fn(async () => 42);
    expect(await secondsToWait(take, 'import')).toBe(42);
    expect(take).toHaveBeenCalledWith('import', RULES.import);
  });

  it('let a reader read when the counter fails, but not write', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const take = async () => {
      throw new Error('down');
    };
    expect(await secondsToWait(take, 'search')).toBe(0);
    expect(await secondsToWait(take, 'editions')).toBe(0);
    await expect(secondsToWait(take, 'import')).rejects.toThrow('down');
    await expect(secondsToWait(take, 'manual')).rejects.toThrow('down');
    expect(warn).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });
});
