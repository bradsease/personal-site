import { icon } from './shared/controls.js';

// Each entry is independent: a failed import never disables the other entries.
export const experiences = [
  {
    id: 'gnc', accessibleName: 'Control',
    icon: icon('spacecraft'), renderer: 'three',
    load: () => import('./scenes/gnc/index.js'),
  },
  {
    id: 'telescope', accessibleName: 'Astrometry',
    icon: icon('trails'), renderer: '2d',
    load: () => import('./scenes/telescope/index.js'),
  },
  {
    id: 'missions', accessibleName: 'Missions',
    icon: icon('orbit'), renderer: 'three',
    load: () => import('./scenes/missions/index.js'),
  },
];
