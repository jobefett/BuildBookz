import { TestBed } from '@angular/core/testing';

import { Supabase } from '../supabase/supabase';
import { Account, authError, signUpMetadata } from './account';
import { Auth } from './auth';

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

  it('tells an email asked for too soon from too many emails of the whole site', () => {
    const code = 'over_email_send_rate_limit';
    const soon = 'For security purposes, you can only request this after 17 seconds.';
    expect(authError({ code, message: soon }).code).toBe('email_too_soon');
    expect(authError({ code, message: 'email rate limit exceeded' }).code).toBe('emails_paused');
    expect(authError({ code: 'over_request_rate_limit' }).code).toBe('rate_limited');
  });

  it('everything else is unknown', () => {
    expect(authError({ code: 'something_new' }).code).toBe('unknown');
    expect(authError({}).code).toBe('unknown');
  });
});

describe('the token of the check for bots', () => {
  const signUp = vi.fn().mockResolvedValue({ error: null });
  const human = vi.fn().mockResolvedValue('token');
  // the ending of SHA-1('password'), as Have I Been Pwned lists it
  const LEAKED = '1E4C9B93F3F0682250B6CF8331B7EE68FD8:42';

  beforeEach(() => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        { provide: Supabase, useValue: { client: { auth: { signUp } } } },
        { provide: Auth, useValue: {} },
      ],
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  const register = (password: string) =>
    TestBed.inject(Account).signUp('a@example.test', password, 'ana', 'Ana', human);

  it('is not used up by a password the site refuses itself', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async () => new Response(LEAKED)),
    );
    expect(await register('password')).toEqual({ ok: false, code: 'leaked_password' });
    expect(human).not.toHaveBeenCalled();
    expect(signUp).not.toHaveBeenCalled();
  });

  it('goes with the request', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async () => new Response('')),
    );
    expect(await register('not-a-leaked-one')).toEqual({ ok: true });
    expect(human).toHaveBeenCalledOnce();
    const [sent] = signUp.mock.calls[0] as [{ options: { captchaToken: string } }];
    expect(sent.options.captchaToken).toBe('token');
  });
});
