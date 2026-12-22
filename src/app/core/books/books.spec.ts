import { genreLabel } from './genres';
import { GENRE_IDS } from './genre-ids';
import { searchTerms } from './books';

describe('searchTerms', () => {
  it('turns words into accent-free prefixes', () => {
    expect(searchTerms('Na Drini ćup')).toBe('na:* & drini:* & cup:*');
    expect(searchTerms('Šešir žene')).toBe('sesir:* & zene:*');
  });

  it('takes a word in any of its spellings', () => {
    expect(searchTerms('Đorđe  Balašević')).toBe('(dorde:* | djordje:*) & balasevic:*');
    expect(searchTerms('djavo u gradu')).toBe('(djavo:* | davo:*) & u:* & gradu:*');
    expect(searchTerms('Дина')).toBe('(дина:* | dina:*)');
  });

  it('drops operators and keeps at most six words', () => {
    expect(searchTerms("dune' | !& (x)")).toBe('dune:* & x:*');
    expect(searchTerms('a b c d e f g h').split(' & ')).toHaveLength(6);
    expect(searchTerms('  !!  ')).toBe('');
  });
});

describe('genreLabel', () => {
  it('has a name for every genre id', () => {
    for (const id of GENRE_IDS) expect(genreLabel(id)).not.toBe(id);
  });

  it('shows unknown ids as they are', () => {
    expect(genreLabel('mystery_box')).toBe('mystery_box');
  });
});
