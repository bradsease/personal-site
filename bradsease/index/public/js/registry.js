import { icon } from './shared/controls.js';

// Each entry is independent: a failed import never disables the other entries.
export const experiences = [
  {
    id: 'gnc', accessibleName: 'GNC · Spacecraft pointing',
    icon: icon('spacecraft'), renderer: 'three',
    load: () => import('./scenes/gnc/index.js'),
  },
  {
    id: 'telescope', accessibleName: 'Telescope Imaging',
    icon: icon('trails'), renderer: '2d',
    load: () => import('./scenes/telescope/index.js'),
  },
  {
    id: 'simulation', accessibleName: 'Modeling & Simulation',
    icon: icon('orbit'), renderer: 'three',
    load: () => import('./scenes/simulation/index.js'),
  },
];
