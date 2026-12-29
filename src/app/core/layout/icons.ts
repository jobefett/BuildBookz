import type { LucideIconData } from '@lucide/angular';

// Icons as plain data for `[lucideIcon]`: unlike an icon component, data adds only its paths to
// the bundle it is used in (every icon component lands in the first load; see CLAUDE.md).

/** A key: the page "Account". */
export const KEY_ICON: LucideIconData = {
  name: 'key-round',
  node: [
    [
      'path',
      {
        d: 'M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z',
      },
    ],
    ['circle', { cx: '16.5', cy: '7.5', r: '.5', fill: 'currentColor' }],
  ],
};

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
