import { throwTooMany, waitOf } from './too-many';
import { tooManyMessagesText, tooManyText } from './too-many-text';

describe('too many', () => {
  it('is what the database says with its own code, and nothing else', () => {
    const refusal = { code: 'PT429', details: '125' };
    expect(() => throwTooMany(refusal)).toThrow();
    expect(waitOf(refusal)).toBe(125);
    expect(waitOf({ code: 'PT429', details: null })).toBe(0);
    expect(() => throwTooMany({ code: '42501' })).not.toThrow();
    expect(() => throwTooMany(null)).not.toThrow();
    for (const other of [{ code: '42501' }, new Error('offline'), null, undefined]) {
      expect(waitOf(other)).toBeNull();
    }
  });

  it('says how long to wait, in minutes and from an hour on in hours', () => {
    expect(tooManyText(0)).toBe('Previše zahteva za kratko vreme. Nastavi za oko 1 min.');
    expect(tooManyText(125)).toContain('3 min.');
    expect(tooManyText(59 * 60)).toContain('59 min.');
    expect(tooManyText(60 * 60)).toContain('1 h.');
    expect(tooManyMessagesText(125)).toBe('Previše poruka za kratko vreme. Nastavi za oko 3 min.');
    expect(tooManyMessagesText(5 * 3600)).toContain('5 h.');
  });
});
