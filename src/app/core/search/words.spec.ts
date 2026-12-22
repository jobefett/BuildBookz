import { looseText, plainText, searchWords, spelledWords } from './words';

describe('plainText', () => {
  it('lowercases and removes accents like the database', () => {
    expect(plainText('Đorđe Balašević')).toBe('dorde balasevic');
    expect(plainText('NIŠ')).toBe('nis');
  });
});

describe('looseText', () => {
  it('is the same for every way to type a Serbian word', () => {
    for (const typed of ['Đorđe', 'djordje', 'DJORDJE', 'dorde', 'Ђорђе']) {
      expect(looseText(typed)).toBe('dorde');
    }
    for (const typed of [
      'Čaša žućkasta Džungla',
      'casa zuckasta dzungla',
      'Чаша жућкаста Џунгла',
    ]) {
      expect(looseText(typed)).toBe('casa zuckasta dzungla');
    }
    expect(looseText('Љубав и његош')).toBe('ljubav i njegos');
  });
});

describe('spelledWords', () => {
  it('has every spelling the database may know a word in', () => {
    expect(spelledWords('Na Drini ćuprija')).toEqual([['na'], ['drini'], ['cuprija']]);
    expect(spelledWords('djordje')).toEqual([['djordje', 'dorde']]);
    expect(spelledWords('Đorđe')).toEqual([['dorde', 'djordje']]);
    expect(spelledWords('Ћуприја')).toEqual([['ћуприја', 'cuprija']]);
    expect(spelledWords('Ђавo'.replace('o', 'о'))).toEqual([['ђаво', 'davo', 'djavo']]);
  });

  it('keeps letters and digits only, at most six words', () => {
    expect(spelledWords("100% o'neil")).toEqual([['100'], ['o'], ['neil']]);
    expect(spelledWords('a b c d e f g')).toHaveLength(6);
    expect(spelledWords(' %_* ')).toEqual([]);
    // an accent written as a sign of its own does not cut the word
    expect(spelledWords('šaka'.normalize('NFD'))).toEqual([['saka']]);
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
