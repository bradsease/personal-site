import { icon } from './shared/controls.js';

// Each entry is independent: a failed import never disables the other entries.
export const experiences = [
  {
    id: 'gnc',
    accessibleName: 'Control',
    description:
      'Tune the control system and watch a spacecraft maneuver between targets.',
    icon: icon('spacecraft'),
    renderer: 'three',
    load: () => import('./scenes/gnc/index.js'),
  },
  {
    id: 'telescope',
    accessibleName: 'Astrometry',
    description:
      'Adjust exposure and noise to reveal satellites against a field of stars.',
    icon: icon('trails'),
    renderer: '2d',
    load: () => import('./scenes/telescope/index.js'),
  },
  {
    id: 'missions',
    accessibleName: 'Missions',
    description:
      'Explore the orbits of real spacecraft around Earth, the Moon, and a Lagrange point.',
    icon: icon('orbit'),
    renderer: 'three',
    load: () => import('./scenes/missions/index.js'),
  },
];
