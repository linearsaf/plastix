/*
 * Starting data for an empty database. Everything here is a placeholder the owner reviews in the
 * admin (pricing stays `isConfigured: false`). Filament slugs, colours and finishes match
 * apps/web/src/lib/demo-filaments.ts so the homepage demo and the real stock agree.
 */

export const PRINTER = {
  name: 'Bambu Lab P1S #1',
  slug: 'bambu-lab-p1s-1',
  model: 'Bambu Lab P1S',
  buildXMm: 256,
  buildYMm: 256,
  buildZMm: 256,
  safetyMarginMm: 6,
  supportedMaterials: ['PLA', 'PETG', 'ABS', 'ASA', 'TPU'],
  hasEnclosure: true,
};

export const NOZZLES_MM = [0.2, 0.4, 0.6, 0.8] as const;
export const ACTIVE_NOZZLE_MM = 0.4;

export const PRESETS = [
  {
    code: 'detail',
    name: 'Detail',
    description: 'Layer 0,12 mm untuk pajangan, figur, dan lengkungan halus.',
    layerHeightMm: 0.12,
    infillPercent: 15,
  },
  {
    code: 'standar',
    name: 'Standar',
    description: 'Layer 0,20 mm: seimbang antara permukaan, kekuatan, dan harga.',
    layerHeightMm: 0.2,
    infillPercent: 15,
  },
  {
    code: 'cepat',
    name: 'Cepat',
    description: 'Layer 0,24 mm untuk prototipe dan uji ukuran.',
    layerHeightMm: 0.24,
    infillPercent: 15,
  },
  {
    code: 'kuat',
    name: 'Kuat',
    description: 'Layer 0,20 mm, dinding 4 lapis, infill 35 % untuk bracket dan part struktural.',
    layerHeightMm: 0.2,
    infillPercent: 35,
  },
] as const;
export const DEFAULT_PRESET = 'standar';

export const MATERIALS = [
  {
    code: 'PLA',
    name: 'PLA',
    description: 'Mudah dicetak dan rapi; untuk dekorasi, hadiah, prototipe visual, organizer.',
    requiresEnclosure: false,
    supportsMultiColor: true,
    densityGCm3: 1.24,
    pricePerKgIdr: 260_000,
  },
  {
    code: 'PETG',
    name: 'PETG',
    description: 'Lebih ulet dan tahan panas ringan dari PLA; untuk part fungsional.',
    requiresEnclosure: false,
    supportsMultiColor: true,
    densityGCm3: 1.27,
    pricePerKgIdr: 290_000,
  },
  {
    code: 'ABS',
    name: 'ABS',
    description: 'Kuat dan tahan suhu lebih tinggi; untuk komponen mekanis.',
    requiresEnclosure: true,
    supportsMultiColor: false,
    densityGCm3: 1.05,
    pricePerKgIdr: 310_000,
  },
  {
    code: 'ASA',
    name: 'ASA',
    description: 'Tahan UV dan cuaca; untuk aksesori luar ruangan dan otomotif.',
    requiresEnclosure: true,
    supportsMultiColor: false,
    densityGCm3: 1.07,
    pricePerKgIdr: 360_000,
  },
  {
    code: 'TPU',
    name: 'TPU 95A',
    description: 'Elastis dan tahan benturan; untuk gasket, bumper, strap.',
    requiresEnclosure: false,
    supportsMultiColor: false,
    densityGCm3: 1.21,
    pricePerKgIdr: 420_000,
  },
] as const;

export type MaterialCode = (typeof MATERIALS)[number]['code'];

interface FilamentSeed {
  slug: string;
  material: MaterialCode;
  colorName: string;
  colorHex: string;
  finish?: 'matte' | 'silk' | 'metallic';
  translucent?: boolean;
}

const BLACK = '#1f1f21';

export const FILAMENTS: readonly FilamentSeed[] = [
  { slug: 'pla-hijau', material: 'PLA', colorName: 'Hijau', colorHex: '#3a894b' },
  { slug: 'pla-putih', material: 'PLA', colorName: 'Putih', colorHex: '#f2f1ec' },
  { slug: 'pla-hitam', material: 'PLA', colorName: 'Hitam', colorHex: BLACK },
  { slug: 'pla-abu', material: 'PLA', colorName: 'Abu', colorHex: '#8e9089' },
  { slug: 'pla-merah', material: 'PLA', colorName: 'Merah', colorHex: '#c62f2a' },
  { slug: 'pla-oranye', material: 'PLA', colorName: 'Oranye', colorHex: '#f2731f' },
  { slug: 'pla-kuning', material: 'PLA', colorName: 'Kuning', colorHex: '#f2c414' },
  { slug: 'pla-biru', material: 'PLA', colorName: 'Biru', colorHex: '#1f5fbf' },
  { slug: 'pla-silk-emas', material: 'PLA', colorName: 'Silk Emas', colorHex: '#d9ab2e', finish: 'silk' },
  {
    slug: 'pla-metalik-perak',
    material: 'PLA',
    colorName: 'Metalik Perak',
    colorHex: '#b9bcc2',
    finish: 'metallic',
  },
  { slug: 'petg-bening', material: 'PETG', colorName: 'Bening', colorHex: '#e3ebe7', translucent: true },
  { slug: 'petg-putih', material: 'PETG', colorName: 'Putih', colorHex: '#f0f0ec' },
  { slug: 'petg-hitam', material: 'PETG', colorName: 'Hitam', colorHex: BLACK },
  { slug: 'petg-biru', material: 'PETG', colorName: 'Biru', colorHex: '#2465c9' },
  { slug: 'abs-putih', material: 'ABS', colorName: 'Putih', colorHex: '#efeee9' },
  { slug: 'abs-hitam', material: 'ABS', colorName: 'Hitam', colorHex: BLACK },
  { slug: 'abs-abu', material: 'ABS', colorName: 'Abu', colorHex: '#8b8d88' },
  { slug: 'asa-putih', material: 'ASA', colorName: 'Putih', colorHex: '#eeede8' },
  { slug: 'asa-hitam', material: 'ASA', colorName: 'Hitam', colorHex: BLACK },
  { slug: 'tpu-merah', material: 'TPU', colorName: 'Merah', colorHex: '#c9372e' },
  { slug: 'tpu-hitam', material: 'TPU', colorName: 'Hitam', colorHex: BLACK },
  { slug: 'tpu-putih', material: 'TPU', colorName: 'Putih', colorHex: '#f0efea' },
];

interface CategoryName {
  name: string;
  nameEn: string;
  slug: string;
}

/** PRD §7: 12 top-level categories, two levels, editable in the admin later. */
export const CATEGORIES: ReadonlyArray<CategoryName & { children: readonly CategoryName[] }> = [
  {
    name: 'Rumah & Dekorasi',
    nameEn: 'Home & Decor',
    slug: 'rumah-dekorasi',
    children: [
      { name: 'Vas', nameEn: 'Vases', slug: 'vas' },
      { name: 'Pot Tanaman', nameEn: 'Planters', slug: 'pot-tanaman' },
      { name: 'Lampu & Kap Lampu', nameEn: 'Lamps & Shades', slug: 'lampu-kap-lampu' },
      { name: 'Hiasan Dinding', nameEn: 'Wall Decor', slug: 'hiasan-dinding' },
      { name: 'Jam', nameEn: 'Clocks', slug: 'jam' },
    ],
  },
  {
    name: 'Organizer & Penyimpanan',
    nameEn: 'Organizers & Storage',
    slug: 'organizer-penyimpanan',
    children: [
      { name: 'Meja Kerja', nameEn: 'Desk', slug: 'meja-kerja' },
      { name: 'Dapur', nameEn: 'Kitchen', slug: 'dapur' },
      { name: 'Kabel', nameEn: 'Cables', slug: 'kabel' },
      { name: 'Laci Modular', nameEn: 'Modular Drawers', slug: 'laci-modular' },
      { name: 'Gantungan Alat', nameEn: 'Tool Holders', slug: 'gantungan-alat' },
    ],
  },
  {
    name: 'Gadget & Elektronik',
    nameEn: 'Gadgets & Electronics',
    slug: 'gadget-elektronik',
    children: [
      { name: 'Stand HP & Tablet', nameEn: 'Phone & Tablet Stands', slug: 'stand-hp-tablet' },
      { name: 'Dudukan Headset', nameEn: 'Headset Stands', slug: 'dudukan-headset' },
      { name: 'Casing Board', nameEn: 'Board Cases', slug: 'casing-board' },
      { name: 'Mount Kamera', nameEn: 'Camera Mounts', slug: 'mount-kamera' },
    ],
  },
  {
    name: 'Mainan & Permainan',
    nameEn: 'Toys & Games',
    slug: 'mainan-permainan',
    children: [
      { name: 'Fidget', nameEn: 'Fidgets', slug: 'fidget' },
      { name: 'Puzzle', nameEn: 'Puzzles', slug: 'puzzle' },
      { name: 'Mainan Artikulasi', nameEn: 'Articulated Toys', slug: 'mainan-artikulasi' },
      { name: 'Aksesori Board Game', nameEn: 'Board Game Accessories', slug: 'aksesori-board-game' },
    ],
  },
  {
    name: 'Figur & Koleksi',
    nameEn: 'Figures & Collectibles',
    slug: 'figur-koleksi',
    children: [
      { name: 'Figur', nameEn: 'Figures', slug: 'figur' },
      { name: 'Miniatur', nameEn: 'Miniatures', slug: 'miniatur' },
      { name: 'Diorama', nameEn: 'Dioramas', slug: 'diorama' },
      { name: 'Bust', nameEn: 'Busts', slug: 'bust' },
    ],
  },
  {
    name: 'Aksesori & Fashion',
    nameEn: 'Accessories & Fashion',
    slug: 'aksesori-fashion',
    children: [
      { name: 'Gantungan Kunci', nameEn: 'Keychains', slug: 'gantungan-kunci' },
      { name: 'Perhiasan', nameEn: 'Jewelry', slug: 'perhiasan' },
      { name: 'Aksesori Tas', nameEn: 'Bag Accessories', slug: 'aksesori-tas' },
    ],
  },
  {
    name: 'Otomotif',
    nameEn: 'Automotive',
    slug: 'otomotif',
    children: [
      { name: 'Interior Mobil', nameEn: 'Car Interior', slug: 'interior-mobil' },
      { name: 'Aksesori Motor', nameEn: 'Motorcycle Accessories', slug: 'aksesori-motor' },
      { name: 'Klip & Holder', nameEn: 'Clips & Holders', slug: 'klip-holder' },
    ],
  },
  {
    name: 'Hobi & Outdoor',
    nameEn: 'Hobbies & Outdoor',
    slug: 'hobi-outdoor',
    children: [
      { name: 'Sepeda', nameEn: 'Cycling', slug: 'sepeda' },
      { name: 'Camping', nameEn: 'Camping', slug: 'camping' },
      { name: 'Memancing', nameEn: 'Fishing', slug: 'memancing' },
      { name: 'Olahraga', nameEn: 'Sports', slug: 'olahraga' },
    ],
  },
  {
    name: 'Fungsional & Teknik',
    nameEn: 'Functional & Engineering',
    slug: 'fungsional-teknik',
    children: [
      { name: 'Bracket', nameEn: 'Brackets', slug: 'bracket' },
      { name: 'Engsel', nameEn: 'Hinges', slug: 'engsel' },
      { name: 'Gear', nameEn: 'Gears', slug: 'gear' },
      { name: 'Klip & Adaptor', nameEn: 'Clips & Adapters', slug: 'klip-adaptor' },
      { name: 'Spare Part', nameEn: 'Spare Parts', slug: 'spare-part' },
    ],
  },
  {
    name: 'Kantor & Pendidikan',
    nameEn: 'Office & Education',
    slug: 'kantor-pendidikan',
    children: [
      { name: 'Alat Tulis', nameEn: 'Stationery', slug: 'alat-tulis' },
      { name: 'Papan Nama', nameEn: 'Name Plates', slug: 'papan-nama' },
      { name: 'Alat Peraga', nameEn: 'Teaching Aids', slug: 'alat-peraga' },
      { name: 'Model Sains', nameEn: 'Science Models', slug: 'model-sains' },
    ],
  },
  {
    name: 'Hadiah & Musiman',
    nameEn: 'Gifts & Seasonal',
    slug: 'hadiah-musiman',
    children: [
      { name: 'Lebaran', nameEn: 'Eid', slug: 'lebaran' },
      { name: 'Natal', nameEn: 'Christmas', slug: 'natal' },
      { name: 'Imlek', nameEn: 'Lunar New Year', slug: 'imlek' },
      { name: '17 Agustus', nameEn: 'Independence Day', slug: '17-agustus' },
      { name: 'Ulang Tahun', nameEn: 'Birthdays', slug: 'ulang-tahun' },
    ],
  },
  {
    name: 'Hewan Peliharaan',
    nameEn: 'Pets',
    slug: 'hewan-peliharaan',
    children: [
      { name: 'Mainan Hewan', nameEn: 'Pet Toys', slug: 'mainan-hewan' },
      { name: 'Tag Nama Hewan', nameEn: 'Pet Name Tags', slug: 'tag-nama-hewan' },
      { name: 'Aksesori Kandang', nameEn: 'Cage Accessories', slug: 'aksesori-kandang' },
    ],
  },
];

/** Indonesian ↔ English search synonyms, pushed to Meilisearch in M7. */
export const SYNONYMS: ReadonlyArray<{ term: string; synonyms: string[] }> = [
  { term: 'gantungan kunci', synonyms: ['keychain', 'keyring'] },
  { term: 'vas', synonyms: ['vase'] },
  { term: 'pot', synonyms: ['planter', 'flower pot'] },
  { term: 'dudukan hp', synonyms: ['phone stand', 'stand hp', 'phone holder'] },
  { term: 'kabel', synonyms: ['cable', 'cord'] },
  { term: 'kotak', synonyms: ['box', 'case', 'enclosure'] },
  { term: 'engsel', synonyms: ['hinge'] },
  { term: 'roda gigi', synonyms: ['gear', 'cog'] },
  { term: 'gantungan', synonyms: ['hook', 'hanger'] },
  { term: 'miniatur', synonyms: ['miniature', 'mini'] },
  { term: 'lampu', synonyms: ['lamp', 'lampshade'] },
  { term: 'figur', synonyms: ['figure', 'figurine'] },
];

/** Draft pricing (PRD §6). Placeholder numbers: the owner reviews and activates them. */
export const DRAFT_PRICING = {
  wasteAndRiskPct: 0.1,
  paymentFeeReservePct: 0.02,
  machineRatePerHourIdr: 15_000,
  postProcessingPerUnitIdr: 2_000,
  setupFeePerLineIdr: 5_000,
  minLinePriceIdr: 15_000,
  roundingStepIdr: 100,
  quoteValidityDays: 7,
  packagingWeightG: 100,
  packagingPaddingMm: 20,
  isConfigured: false,
};
