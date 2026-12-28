/** Have I Been Pwned: passwords that became public with somebody else's site. */
const RANGE = 'https://api.pwnedpasswords.com/range/';

/**
 * Whether the password is among the leaked ones. Only the first 5 characters of its SHA-1 leave
 * the browser; the service answers with every ending it knows for them, padded so that not even
 * the size of the answer says anything. Without an answer the password is let through: a service
 * that is down must not keep readers out.
 */
export async function isLeaked(password: string): Promise<boolean> {
  try {
    const bytes = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(password));
    const hash = Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase();
    const response = await fetch(RANGE + hash.slice(0, 5), {
      headers: { 'Add-Padding': 'true' },
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(3000),
    });
    return response.ok && knows(await response.text(), hash.slice(5));
  } catch {
    return false;
  }
}

/** Lines are "ENDING:COUNT"; the padding is lines with the count 0. */
export function knows(answer: string, ending: string): boolean {
  return answer.split(/\r?\n/).some((line) => {
    const [found, count] = line.split(':');
    return found === ending && Number(count) > 0;
  });
}
