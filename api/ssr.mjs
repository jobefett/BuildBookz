// Vercel serverless entry: runs the Angular SSR Express app for every request that is not a static file.
// Static assets come from dist/bookz/browser (see vercel.json); the Angular engine handles locale
// redirects ("/" -> "/sr/" or "/en/") and server-side rendering.
import { reqHandler } from '../dist/bookz/server/server.mjs';

export default reqHandler;
