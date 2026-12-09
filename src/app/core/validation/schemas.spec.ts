import {
  emailSchema,
  passwordSchema,
  profileSchema,
  signUpSchema,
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
});
