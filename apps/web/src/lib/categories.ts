import type { AppHref } from '@/i18n/navigation.ts';
/**
 * The 12 top-level library categories (PRD §7). `key` names the message under `categories.*`;
 * `slug` is the `?kategori=` value the library (M7) filters on.
 */
export const CATEGORIES = [
  { key: 'homeDecor', slug: 'rumah-dekorasi' },
  { key: 'organizer', slug: 'organizer-penyimpanan' },
  { key: 'gadget', slug: 'gadget-elektronik' },
  { key: 'toys', slug: 'mainan-permainan' },
  { key: 'figures', slug: 'figur-koleksi' },
  { key: 'fashion', slug: 'aksesori-fashion' },
  { key: 'automotive', slug: 'otomotif' },
  { key: 'outdoor', slug: 'hobi-outdoor' },
  { key: 'engineering', slug: 'fungsional-teknik' },
  { key: 'office', slug: 'kantor-pendidikan' },
  { key: 'gifts', slug: 'hadiah-musiman' },
  { key: 'pets', slug: 'hewan-peliharaan' },
] as const;

export type CategoryKey = (typeof CATEGORIES)[number]['key'];

const SLUGS = new Map<CategoryKey, string>(CATEGORIES.map((c) => [c.key, c.slug]));

/** Library listing filtered to one category. The route lands in M7. */
export function categoryHref(key: CategoryKey): AppHref {
  return { pathname: '/library', query: { kategori: SLUGS.get(key) ?? '' } };
}
