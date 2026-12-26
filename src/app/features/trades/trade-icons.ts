import type { LucideIconData } from '@lucide/angular';

// Icons only the trade pages use, as data for `[lucideIcon]`: an icon component would put every
// icon into the first load (see CLAUDE.md, "The first load").

export const GIFT_ICON: LucideIconData = {
  name: 'gift',
  node: [
    ['rect', { x: '3', y: '7', width: '18', height: '4', rx: '1' }],
    ['path', { d: 'M12 7v14' }],
    ['path', { d: 'M20 11v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8' }],
    ['path', { d: 'M7.5 7a1 1 0 0 1 0-5A4.8 8 0 0 1 12 7a4.8 8 0 0 1 4.5-5 1 1 0 0 1 0 5' }],
  ],
};

export const HOURGLASS_ICON: LucideIconData = {
  name: 'hourglass',
  node: [
    ['path', { d: 'M5 22h14' }],
    ['path', { d: 'M5 2h14' }],
    ['path', { d: 'M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22' }],
    ['path', { d: 'M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2' }],
  ],
};

export const ALERT_ICON: LucideIconData = {
  name: 'triangle-alert',
  node: [
    ['path', { d: 'm21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3' }],
    ['path', { d: 'M12 9v4' }],
    ['path', { d: 'M12 17h.01' }],
  ],
};

export const ARROW_RIGHT_ICON: LucideIconData = {
  name: 'arrow-right',
  node: [
    ['path', { d: 'M5 12h14' }],
    ['path', { d: 'm12 5 7 7-7 7' }],
  ],
};
