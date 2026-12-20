// Renders the site's own images with a browser. Run after changing their HTML:
//   node scripts/make-images.mjs
// scripts/og-image.html → public/og.jpg (1200×630), the default link-preview image
// scripts/icon.html     → public/favicon.ico (16, 32, 48) and public/apple-touch-icon.png (180)
import { chromium } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const source = (name) => pathToFileURL(fileURLToPath(new URL(name, import.meta.url))).href;
const target = (name) => fileURLToPath(new URL(`../public/${name}`, import.meta.url));

/** An .ico file is a small directory followed by one PNG per size. */
function ico(images) {
  const head = Buffer.alloc(6 + 16 * images.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(images.length, 4);
  let offset = head.length;
  images.forEach(({ size, png }, i) => {
    const entry = 6 + 16 * i;
    head.writeUInt8(size, entry);
    head.writeUInt8(size, entry + 1);
    head.writeUInt16LE(1, entry + 4);
    head.writeUInt16LE(32, entry + 6);
    head.writeUInt32LE(png.length, entry + 8);
    head.writeUInt32LE(offset, entry + 12);
    offset += png.length;
  });
  return Buffer.concat([head, ...images.map(({ png }) => png)]);
}

const browser = await chromium.launch();
try {
  const shoot = async (file, width, height, { query = '', ...image } = {}) => {
    const page = await browser.newPage({ viewport: { width, height } });
    await page.goto(source(file) + query, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    const shot = await page.screenshot({ type: 'png', omitBackground: true, ...image });
    await page.close();
    return shot;
  };

  // a photograph's format: some messengers show no preview for a large file
  const jpeg = { type: 'jpeg', quality: 88, omitBackground: false };
  writeFileSync(target('og.jpg'), await shoot('./og-image.html', 1200, 630, jpeg));
  const sizes = [];
  for (const size of [16, 32, 48])
    sizes.push({ size, png: await shoot('./icon.html', size, size) });
  writeFileSync(target('favicon.ico'), ico(sizes));
  writeFileSync(
    target('apple-touch-icon.png'),
    await shoot('./icon.html', 180, 180, { query: '?tile' }),
  );
  console.log('wrote og.jpg, favicon.ico and apple-touch-icon.png');
} finally {
  await browser.close();
}
