import { authError, signUpMetadata } from './account';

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

describe('authError', () => {
  it('names what a page can tell the reader', () => {
    expect(authError({ code: 'current_password_invalid' }).code).toBe('wrong_password');
    expect(authError({ code: 'captcha_failed' }).code).toBe('not_human');
    expect(authError({ code: 'email_exists' }).code).toBe('address_refused');
    expect(authError({ code: 'otp_expired' }).code).toBe('otp_expired');
  });

  it('everything else is unknown', () => {
    expect(authError({ code: 'something_new' }).code).toBe('unknown');
    expect(authError({}).code).toBe('unknown');
  });
});
