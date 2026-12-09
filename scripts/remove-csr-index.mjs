// Every page is rendered on the server (RenderMode.Server), so the browser output must not
// contain an HTML shell: Vercel served `sr/index.csr.html` as a static file for `/sr/`, which
// skipped the SSR server (no session, no Supabase config). The SSR server keeps its own copy
// of the shell in its manifest, so the browser copy is not needed.
import { readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const browser = join(import.meta.dirname, '../dist/bookz/browser');

for (const entry of readdirSync(browser, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const file = join(browser, entry.name, 'index.csr.html');
  rmSync(file, { force: true });
}
