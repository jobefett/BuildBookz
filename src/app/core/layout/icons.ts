import type { LucideIconData } from '@lucide/angular';

// Icons as plain data for `[lucideIcon]`: unlike an icon component, data adds only its paths to
// the bundle it is used in (every icon component lands in the first load; see CLAUDE.md).

/** A ticket with a perforation: the reader's own trades. */
export const TICKET_ICON: LucideIconData = {
  name: 'ticket',
  node: [
    [
      'path',
      {
        d: 'M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z',
      },
    ],
    ['path', { d: 'M13 5v2' }],
    ['path', { d: 'M13 17v2' }],
    ['path', { d: 'M13 11v2' }],
  ],
};
