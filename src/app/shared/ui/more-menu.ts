import type { ConnectedPosition } from '@angular/cdk/overlay';
import type { LucideIconData } from '@lucide/angular';

// What the "⋯" menus next to a reader and a review share.

/** "⋯"; as data, because an icon component would land in the first load (see CLAUDE.md). */
export const MORE_ICON: LucideIconData = {
  name: 'ellipsis',
  node: [
    ['circle', { cx: '12', cy: '12', r: '1' }],
    ['circle', { cx: '19', cy: '12', r: '1' }],
    ['circle', { cx: '5', cy: '12', r: '1' }],
  ],
};

/** The menu under its button, their right edges in line. */
export const MENU_BELOW_END: ConnectedPosition[] = [
  { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 6 },
];
