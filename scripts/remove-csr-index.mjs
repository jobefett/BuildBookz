// Every page is rendered on the server (RenderMode.Server), so the browser output must not
// contain an HTML shell: Vercel served `sr/index.csr.html` as a static file for `/sr/`, which
// skipped the SSR server (no session, no Supabase config). The SSR server keeps its own copy
// of the shell in its manifest, so the browser copy is not needed.
// After removing it, the build fails if any other HTML file is left in the browser output
// (e.g. a prerendered page), because Vercel would serve it without the SSR server as well.
import { readdirSync, rmSync } from 'node:fs';
import { join, relative } from 'node:path';

const browser = join(import.meta.dirname, '../dist/bookz/browser');

// English is in the root of the folder, the other languages each in their own
rmSync(join(browser, 'index.csr.html'), { force: true });
for (const entry of readdirSync(browser, { withFileTypes: true })) {
  if (entry.isDirectory()) rmSync(join(browser, entry.name, 'index.csr.html'), { force: true });
}

const leftovers = readdirSync(browser, { recursive: true })
  .map(String)
  .filter((file) => file.endsWith('.html'));

if (leftovers.length > 0) {
  console.error(
    `HTML files in ${relative(process.cwd(), browser)} would bypass the SSR server on Vercel:\n` +
      leftovers.map((file) => `  ${file}`).join('\n'),
  );
  process.exit(1);
}
