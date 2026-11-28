import type { AppHref } from '@/i18n/navigation.ts';
/**
 * The 12 top-level library categories (PRD §7). `key` names the message under `categories.*`;
 * `slug` is the `?kategori=` value the library (M7) filters on. `names` are search keywords only, so
 * the Ctrl K palette finds a category in either language (kept equal to the messages by a test).
 */
export const CATEGORIES = [
  { key: 'homeDecor', slug: 'rumah-dekorasi', names: { id: 'Rumah & Dekorasi', en: 'Home & Decor' } },
  {
    key: 'organizer',
    slug: 'organizer-penyimpanan',
    names: { id: 'Organizer & Penyimpanan', en: 'Organizers & Storage' },
  },
  {
    key: 'gadget',
    slug: 'gadget-elektronik',
    names: { id: 'Gadget & Elektronik', en: 'Gadgets & Electronics' },
  },
  { key: 'toys', slug: 'mainan-permainan', names: { id: 'Mainan & Permainan', en: 'Toys & Games' } },
  { key: 'figures', slug: 'figur-koleksi', names: { id: 'Figur & Koleksi', en: 'Figures & Collectibles' } },
  {
    key: 'fashion',
    slug: 'aksesori-fashion',
    names: { id: 'Aksesori & Fashion', en: 'Accessories & Fashion' },
  },
  { key: 'automotive', slug: 'otomotif', names: { id: 'Otomotif', en: 'Automotive' } },
  { key: 'outdoor', slug: 'hobi-outdoor', names: { id: 'Hobi & Outdoor', en: 'Hobbies & Outdoors' } },
  {
    key: 'engineering',
    slug: 'fungsional-teknik',
    names: { id: 'Fungsional & Teknik', en: 'Functional & Engineering' },
  },
  {
    key: 'office',
    slug: 'kantor-pendidikan',
    names: { id: 'Kantor & Pendidikan', en: 'Office & Education' },
  },
  { key: 'gifts', slug: 'hadiah-musiman', names: { id: 'Hadiah & Musiman', en: 'Gifts & Seasonal' } },
  { key: 'pets', slug: 'hewan-peliharaan', names: { id: 'Hewan Peliharaan', en: 'Pets' } },
] as const;

export type CategoryKey = (typeof CATEGORIES)[number]['key'];

const SLUGS = new Map<CategoryKey, string>(CATEGORIES.map((c) => [c.key, c.slug]));

/** Library listing filtered to one category. The route lands in M7. */
export function categoryHref(key: CategoryKey): AppHref {
  return { pathname: '/library', query: { kategori: SLUGS.get(key) ?? '' } };
}
