import { plainText, searchWords } from './words';

describe('plainText', () => {
  it('lowercases and removes accents like the database', () => {
    expect(plainText('Đorđe Balašević')).toBe('dorde balasevic');
    expect(plainText('NIŠ')).toBe('nis');
  });
});

describe('searchWords', () => {
  it('keeps letters and digits only, at most six words', () => {
    expect(searchWords('marko_sf  Novi-Sad')).toEqual(['marko', 'sf', 'novi', 'sad']);
    expect(searchWords("100% o'neil")).toEqual(['100', 'o', 'neil']);
    expect(searchWords('a b c d e f g')).toHaveLength(6);
    expect(searchWords(' %_* ')).toEqual([]);
  });
});
