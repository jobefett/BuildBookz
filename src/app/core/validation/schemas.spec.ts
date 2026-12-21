import {
  emailSchema,
  messageSchema,
  passwordSchema,
  profileSchema,
  reviewSchema,
  signUpSchema,
  tradeContactSchema,
  tradeFailNoteSchema,
  tradeRequestSchema,
  usernameSchema,
} from './schemas';

describe('validation schemas', () => {
  it('accepts usernames that match the database rule and lowercases them', () => {
    expect(usernameSchema.parse('  Ana.Cita_1 ')).toBe('ana.cita_1');
    for (const bad of ['ab', 'a'.repeat(31), 'ana cita', 'ana-cita', 'šime', 'ana!']) {
      expect(usernameSchema.safeParse(bad).success, bad).toBe(false);
    }
  });

  it('checks email addresses and password length', () => {
    expect(emailSchema.parse(' ana@example.test ')).toBe('ana@example.test');
    expect(emailSchema.safeParse('ana@').success).toBe(false);
    expect(passwordSchema.safeParse('1234567').success).toBe(false);
    expect(passwordSchema.safeParse('12345678').success).toBe(true);
  });

  it('reports the first problem of a sign-up form with a translated message', () => {
    const result = signUpSchema.safeParse({
      username: 'x',
      email: 'ana@example.test',
      password: 'long-enough',
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(['username']);
    expect(result.error?.issues[0]?.message).toContain('3–30');
  });

  it('limits profile fields like the database does', () => {
    const ok = { display_name: 'Ana', city: '', bio: '' };
    expect(profileSchema.safeParse(ok).success).toBe(true);
    expect(profileSchema.safeParse({ ...ok, display_name: '   ' }).success).toBe(false);
    expect(profileSchema.safeParse({ ...ok, city: 'x'.repeat(61) }).success).toBe(false);
    expect(profileSchema.safeParse({ ...ok, bio: 'x'.repeat(501) }).success).toBe(false);
  });

  it('takes a rating from 1 to 5 and trims the review text', () => {
    expect(reviewSchema.parse({ rating: 4, body: '  Divna.  ' })).toEqual({
      rating: 4,
      body: 'Divna.',
    });
    for (const rating of [null, 0, 6, 3.5]) {
      const result = reviewSchema.safeParse({ rating, body: '' });
      expect(result.success, String(rating)).toBe(false);
      expect(result.error?.issues[0]?.message).toBe('Izaberi ocenu od 1 do 5.');
    }
    expect(reviewSchema.safeParse({ rating: 5, body: 'a'.repeat(4001) }).success).toBe(false);
    expect(reviewSchema.safeParse({ rating: 5, body: ` ${'a'.repeat(4000)} ` }).success).toBe(true);
  });
  it('limits trade notes and contacts like the database does', () => {
    expect(tradeRequestSchema.parse({ note: '  Hi  ' }).note).toBe('Hi');
    expect(tradeRequestSchema.safeParse({ note: 'x'.repeat(501) }).success).toBe(false);
    expect(tradeFailNoteSchema.parse('  Nije došao.  ')).toBe('Nije došao.');
    expect(tradeFailNoteSchema.safeParse('   ').success).toBe(false);
    expect(tradeFailNoteSchema.safeParse('x'.repeat(201)).success).toBe(false);
    expect(tradeContactSchema.parse('  @me ')).toBe('@me');
    expect(tradeContactSchema.safeParse('x'.repeat(201)).success).toBe(false);
  });

  it('takes a message of 1–2000 characters, trimmed, never blank', () => {
    expect(messageSchema.parse('  Zdravo!\n ')).toBe('Zdravo!');
    expect(messageSchema.safeParse(' \n\t ').success).toBe(false);
    expect(messageSchema.safeParse('x'.repeat(2001)).success).toBe(false);
    expect(messageSchema.safeParse(` ${'x'.repeat(2000)} `).success).toBe(true);
  });
});
