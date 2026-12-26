import { signUpMetadata } from './auth';

describe('signUpMetadata', () => {
  it('keeps the typed case for the display name and the lower-case username', () => {
    expect(signUpMetadata('boban', ' Boban ', 'en')).toEqual({
      username: 'boban',
      display_name: 'Boban',
      lang: 'en',
    });
    expect(signUpMetadata('ana.cita', 'Ana.Cita', 'sr')).toEqual({
      username: 'ana.cita',
      display_name: 'Ana.Cita',
      lang: 'sr',
    });
  });

  it('falls back to the username', () => {
    expect(signUpMetadata('boban', '  ', 'en').display_name).toBe('boban');
  });
});
