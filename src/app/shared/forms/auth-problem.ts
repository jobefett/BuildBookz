import type { AuthErrorCode } from '../../core/auth/account';

/** What a form about the account says when Supabase refuses. */
export function authProblem(code: AuthErrorCode): string {
  switch (code) {
    case 'invalid_credentials':
      return $localize`:@@auth.error.credentials:Pogrešan email ili lozinka.`;
    case 'wrong_password':
      return $localize`:@@auth.error.wrongPassword:Lozinka nije tačna.`;
    case 'weak_password':
      return $localize`:@@auth.error.weak:Lozinka je preslaba. Izaberi dužu ili manje očiglednu.`;
    case 'leaked_password':
      return $localize`:@@auth.error.leaked:Ova lozinka je procurela na nekom drugom sajtu, pa nije bezbedna. Izaberi drugu.`;
    case 'same_password':
      return $localize`:@@auth.error.same:To je već tvoja lozinka. Izaberi drugu.`;
    case 'address_refused':
      return $localize`:@@auth.error.address:Ova adresa ne može da se koristi. Probaj drugu.`;
    case 'not_human':
      return $localize`:@@auth.error.notHuman:Provera da nisi robot nije prošla. Osveži stranicu ili isključi blokator za ovaj sajt, pa probaj ponovo.`;
    case 'otp_expired':
      return $localize`:@@auth.error.expired:Link više ne važi. Zatraži novi.`;
    case 'rate_limited':
      return $localize`:@@auth.error.rateLimited:Previše pokušaja. Sačekaj malo pa probaj ponovo.`;
    case 'email_too_soon':
      return $localize`:@@auth.error.emailTooSoon:Novi mejl možeš da zatražiš za minut.`;
    case 'emails_paused':
      return $localize`:@@auth.error.emailsPaused:Mejl trenutno ne može da se pošalje. Probaj ponovo malo kasnije.`;
    default:
      return $localize`:@@auth.error.unknown:Nešto nije u redu. Probaj ponovo za koji trenutak.`;
  }
}

/** Refusals that belong under the field of the new password. */
export function aboutNewPassword(code: AuthErrorCode): boolean {
  return code === 'weak_password' || code === 'leaked_password' || code === 'same_password';
}
