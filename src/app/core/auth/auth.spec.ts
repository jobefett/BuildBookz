import { signUpMetadata } from './auth';

describe('signUpMetadata', () => {
  it('keeps the typed case for the display name and the lower-case username', () => {
    expect(signUpMetadata('boban', ' Boban ')).toEqual({
      username: 'boban',
      display_name: 'Boban',
    });
    expect(signUpMetadata('ana.cita', 'Ana.Cita')).toEqual({
      username: 'ana.cita',
      display_name: 'Ana.Cita',
    });
  });

  it('falls back to the username', () => {
    expect(signUpMetadata('boban', '  ')).toEqual({ username: 'boban', display_name: 'boban' });
  });
});
