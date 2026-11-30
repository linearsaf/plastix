import type { DemoFilament } from './demo-filaments.ts';
import type { Vec3 } from './plate-geometry.ts';

/**
 * The model the homepage plate shows before a visitor has a file: the Armored Mewtwo Diorama
 * (Dommivat, painted for multicolour by Kopp3D), reduced from 720 k to 100 k triangles for the
 * web and kept in its four painted AMS colours.
 */
export const HOME_SAMPLE = {
  url: '/samples/armored-mewtwo.3mf',
  name: 'armored-mewtwo.3mf',
  /** Bounding size measured from the file above. */
  sizeMm: [157.96, 160.12, 172.32] as Vec3,
  /**
   * The PLA filaments the file was painted with, per AMS slot (its `filament_colour` and
   * `filament_settings_id`). The plate shows these until a visitor picks a stock colour.
   */
  filaments: [
    { id: 'sample-pla-silk-biru-es', label: 'Biru Es Silk', hex: '#A3D8E1', finish: 'silk' },
    { id: 'sample-pla-matte-putih', label: 'Putih Matte', hex: '#F1F2F3' },
    { id: 'sample-pla-silk-merah', label: 'Merah Silk', hex: '#FF0000', finish: 'silk' },
    { id: 'sample-pla-hitam', label: 'Hitam', hex: '#000000' },
  ] as const satisfies readonly DemoFilament[],
  /** The slot with the most detail (the white armour): the colour a single-colour material prints. */
  primarySlot: 1,
} as const;
