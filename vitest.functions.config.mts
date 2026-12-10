import { defineConfig } from 'vitest/config';

/**
 * Unit tests for the pure modules of the Edge Functions (supabase/functions/**). They run on
 * Node; Deno's `npm:` specifiers are mapped to the same packages from node_modules.
 */
export default defineConfig({
  resolve: {
    alias: [{ find: /^npm:zod@.*$/, replacement: 'zod' }],
  },
  test: {
    include: ['supabase/functions/**/*.test.ts'],
    environment: 'node',
  },
});
