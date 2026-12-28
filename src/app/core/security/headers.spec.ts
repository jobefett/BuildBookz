/// <reference types="node" />
// Runs on Node (Vitest): reads src/index.html from the project root.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

import {
  CSS_LOADER_HASH,
  EVENT_CONTRACT_HASH,
  SECURITY_HEADERS,
  THEME_SCRIPT_HASH,
  contentSecurityPolicy,
} from './headers';

const sha256 = (text: string) => `sha256-${createHash('sha256').update(text).digest('base64')}`;

function directive(csp: string, name: string): string[] {
  const found = csp.split('; ').find((part) => part.startsWith(`${name} `));
  return found ? found.split(' ').slice(1) : [];
}

describe('contentSecurityPolicy', () => {
  const csp = contentSecurityPolicy({ nonce: 'abc123==', supabaseUrl: 'https://x.supabase.co/' });

  it('allows only our scripts, the nonce and the fixed inline scripts', () => {
    expect(directive(csp, 'script-src')).toEqual([
      "'self'",
      "'nonce-abc123=='",
      `'${THEME_SCRIPT_HASH}'`,
      `'${EVENT_CONTRACT_HASH}'`,
      `'${CSS_LOADER_HASH}'`,
      'https://challenges.cloudflare.com',
    ]);
    expect(directive(csp, 'frame-src')).toEqual(['https://challenges.cloudflare.com']);
    expect(csp).not.toContain("'unsafe-eval'");
  });

  it('lets the browser talk to Supabase and to the list of leaked passwords', () => {
    expect(directive(csp, 'connect-src')).toEqual([
      "'self'",
      'https://x.supabase.co',
      'wss://x.supabase.co',
      'https://api.pwnedpasswords.com',
    ]);
    expect(directive(csp, 'img-src')).toContain('https://x.supabase.co');
  });

  it('forbids framing, plugins and foreign form targets', () => {
    expect(directive(csp, 'frame-ancestors')).toEqual(["'none'"]);
    expect(directive(csp, 'object-src')).toEqual(["'none'"]);
    expect(directive(csp, 'form-action')).toEqual(["'self'"]);
    expect(directive(csp, 'base-uri')).toEqual(["'self'"]);
  });

  it('works without a database', () => {
    const local = contentSecurityPolicy({ nonce: 'n', supabaseUrl: null });
    expect(directive(local, 'connect-src')).toEqual(["'self'", 'https://api.pwnedpasswords.com']);
  });

  it('a local http Supabase is allowed by its origin', () => {
    const local = contentSecurityPolicy({ nonce: 'n', supabaseUrl: 'http://127.0.0.1:54321' });
    expect(directive(local, 'connect-src')).toContain('http://127.0.0.1:54321');
    expect(directive(local, 'connect-src')).toContain('ws://127.0.0.1:54321');
  });
});

describe('inline script hashes', () => {
  it('match the theme script in src/index.html', () => {
    const html = readFileSync('src/index.html', 'utf8');
    const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
    expect(scripts).toHaveLength(1);
    expect(THEME_SCRIPT_HASH).toBe(sha256(scripts[0]));
  });

  it("match Angular's event replay contract", () => {
    const contract = readFileSync(
      'node_modules/@angular/core/event-dispatch-contract.min.js',
      'utf8',
    );
    expect(EVENT_CONTRACT_HASH).toBe(sha256(contract));
  });
});

describe('SECURITY_HEADERS', () => {
  it('turns off sniffing and framing', () => {
    expect(SECURITY_HEADERS['X-Content-Type-Options']).toBe('nosniff');
    expect(SECURITY_HEADERS['X-Frame-Options']).toBe('DENY');
  });
});
