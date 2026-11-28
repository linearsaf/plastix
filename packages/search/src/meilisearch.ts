import { Meilisearch } from 'meilisearch';

export type MeiliClient = Meilisearch;

export const CATALOG_INDEX_UID = 'catalog_items';

export interface CatalogSearchDocument {
  id: string;
  title: string;
  titleEn: string | null;
  slug: string;
  description: string;
  descriptionEn: string | null;
  primaryCategorySlug: string;
  secondaryCategorySlug: string | null;
  categorySlugs: string[];
  categoryNames: string[];
  tags: string[];
  recommendedMaterials: string[];
  minPriceIdr: number;
  minPrintTimeSec: number;
  sizeClass: 'S' | 'M' | 'L';
  isScalable: boolean;
  needsSupport: boolean;
  assemblyType: 'SINGLE_PART' | 'MULTI_PART';
  purpose: 'FUNCTIONAL' | 'DECORATIVE';
  designSource: 'SAF_OWNED' | 'COMMUNITY';
  licenseType: 'SAF_OWNED' | 'CC0' | 'CC_BY';
  activeNozzles: number[];
  thumbnailKey: string | null;
  popularityScore: number;
  createdAtTs: number;
}

export type CatalogSortMode = 'relevance' | 'popular' | 'newest' | 'price_asc' | 'price_desc';

export interface CatalogSearchParams {
  q?: string | undefined;
  category?: string | undefined;
  material?: string | undefined;
  minPrice?: number | undefined;
  maxPrice?: number | undefined;
  maxPrintHours?: number | undefined;
  sizeClass?: 'S' | 'M' | 'L' | undefined;
  isScalable?: boolean | undefined;
  needsSupport?: boolean | undefined;
  assemblyType?: 'SINGLE_PART' | 'MULTI_PART' | undefined;
  purpose?: 'FUNCTIONAL' | 'DECORATIVE' | undefined;
  designSource?: 'SAF_OWNED' | 'COMMUNITY' | undefined;
  licenseType?: 'SAF_OWNED' | 'CC0' | 'CC_BY' | undefined;
  nozzle?: number | undefined;
  sort?: CatalogSortMode | undefined;
  page?: number | undefined;
  limit?: number | undefined;
}

export interface CatalogSearchResponse {
  hits: CatalogSearchDocument[];
  total: number;
  page: number;
  limit: number;
  facets: Record<string, Record<string, number>>;
}

export const DEFAULT_ID_EN_SYNONYMS: Record<string, string[]> = {
  'gantungan kunci': ['keychain', 'keyring'],
  keychain: ['gantungan kunci', 'keyring'],
  vas: ['vase'],
  vase: ['vas'],
  pot: ['planter', 'flower pot'],
  planter: ['pot', 'pot tanaman'],
  'dudukan hp': ['phone stand', 'phone holder', 'stand hp'],
  'phone stand': ['dudukan hp', 'stand hp'],
  'stand hp': ['phone stand', 'dudukan hp', 'phone holder'],
  kabel: ['cable', 'cord'],
  cable: ['kabel'],
  kotak: ['box', 'case', 'enclosure'],
  box: ['kotak', 'wadah'],
  engsel: ['hinge'],
  hinge: ['engsel'],
  'roda gigi': ['gear', 'cog'],
  gear: ['roda gigi'],
  gantungan: ['hook', 'hanger'],
  hook: ['gantungan'],
  miniatur: ['miniature', 'mini'],
  miniature: ['miniatur'],
  lampu: ['lamp', 'lampshade'],
  lamp: ['lampu'],
  figur: ['figure', 'figurine'],
  figure: ['figur'],
};

/** Builds a bi-directional Meilisearch synonym map from DB `search_synonyms` rows. */
export function buildSynonymsMap(
  rows: ReadonlyArray<{ term: string; synonyms: readonly string[] }>,
): Record<string, string[]> {
  const map: Record<string, Set<string>> = {};
  const add = (key: string, value: string) => {
    const k = key.trim().toLowerCase();
    const v = value.trim().toLowerCase();
    if (!k || !v || k === v) return;
    map[k] ??= new Set<string>();
    map[k].add(v);
  };
  for (const [term, syns] of Object.entries(DEFAULT_ID_EN_SYNONYMS)) {
    for (const syn of syns) add(term, syn);
  }
  for (const row of rows) {
    for (const syn of row.synonyms) {
      add(row.term, syn);
      add(syn, row.term);
    }
  }
  const out: Record<string, string[]> = {};
  for (const [k, set] of Object.entries(map)) {
    out[k] = [...set];
  }
  return out;
}

export function createMeiliClient(env: {
  MEILISEARCH_URL: string;
  MEILISEARCH_MASTER_KEY: string;
}): Meilisearch {
  return new Meilisearch({
    host: env.MEILISEARCH_URL,
    apiKey: env.MEILISEARCH_MASTER_KEY,
  });
}

function escapeMeiliFilterValue(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

export function buildFilterExpression(params: CatalogSearchParams): string[] {
  const filters: string[] = [];
  if (params.category) {
    filters.push(`categorySlugs = "${escapeMeiliFilterValue(params.category)}"`);
  }
  if (params.material) {
    filters.push(`recommendedMaterials = "${escapeMeiliFilterValue(params.material.toUpperCase())}"`);
  }
  if (typeof params.minPrice === 'number' && Number.isFinite(params.minPrice)) {
    filters.push(`minPriceIdr >= ${Math.max(0, Math.round(params.minPrice))}`);
  }
  if (typeof params.maxPrice === 'number' && Number.isFinite(params.maxPrice)) {
    filters.push(`minPriceIdr <= ${Math.max(0, Math.round(params.maxPrice))}`);
  }
  if (
    typeof params.maxPrintHours === 'number' &&
    Number.isFinite(params.maxPrintHours) &&
    params.maxPrintHours > 0
  ) {
    filters.push(`minPrintTimeSec <= ${Math.round(params.maxPrintHours * 3600)}`);
  }
  if (params.sizeClass) {
    filters.push(`sizeClass = "${escapeMeiliFilterValue(params.sizeClass)}"`);
  }
  if (typeof params.isScalable === 'boolean') {
    filters.push(`isScalable = ${params.isScalable}`);
  }
  if (typeof params.needsSupport === 'boolean') {
    filters.push(`needsSupport = ${params.needsSupport}`);
  }
  if (params.assemblyType) {
    filters.push(`assemblyType = "${escapeMeiliFilterValue(params.assemblyType)}"`);
  }
  if (params.purpose) {
    filters.push(`purpose = "${escapeMeiliFilterValue(params.purpose)}"`);
  }
  if (params.designSource) {
    filters.push(`designSource = "${escapeMeiliFilterValue(params.designSource)}"`);
  }
  if (params.licenseType) {
    filters.push(`licenseType = "${escapeMeiliFilterValue(params.licenseType)}"`);
  }
  if (typeof params.nozzle === 'number' && Number.isFinite(params.nozzle)) {
    filters.push(`activeNozzles = ${params.nozzle}`);
  }
  return filters;
}

export async function ensureCatalogIndex(
  client: Meilisearch,
  synonyms: Record<string, string[]> = DEFAULT_ID_EN_SYNONYMS,
): Promise<void> {
  const existingIndexes = await client.getIndexes();
  const exists = existingIndexes.results.some((idx) => idx.uid === CATALOG_INDEX_UID);
  if (!exists) {
    await client.createIndex(CATALOG_INDEX_UID, { primaryKey: 'id' }).waitTask();
  }

  const index = client.index<CatalogSearchDocument>(CATALOG_INDEX_UID);
  await index
    .updateSettings({
      searchableAttributes: ['title', 'titleEn', 'tags', 'categoryNames', 'description', 'descriptionEn'],
      filterableAttributes: [
        'categorySlugs',
        'recommendedMaterials',
        'minPriceIdr',
        'minPrintTimeSec',
        'sizeClass',
        'isScalable',
        'needsSupport',
        'assemblyType',
        'purpose',
        'designSource',
        'licenseType',
        'activeNozzles',
      ],
      sortableAttributes: ['minPriceIdr', 'popularityScore', 'createdAtTs'],
      synonyms,
      typoTolerance: {
        enabled: true,
      },
    })
    .waitTask();
}

export async function indexCatalogDocuments(
  client: Meilisearch,
  docs: CatalogSearchDocument[],
): Promise<void> {
  if (docs.length === 0) return;
  const index = client.index<CatalogSearchDocument>(CATALOG_INDEX_UID);
  await index.addDocuments(docs).waitTask();
}

export async function removeCatalogDocument(client: Meilisearch, id: string): Promise<void> {
  const index = client.index<CatalogSearchDocument>(CATALOG_INDEX_UID);
  await index.deleteDocument(id).waitTask();
}

export async function updateCatalogSynonyms(
  client: Meilisearch,
  synonyms: Record<string, string[]>,
): Promise<void> {
  await ensureCatalogIndex(client, synonyms);
  const index = client.index<CatalogSearchDocument>(CATALOG_INDEX_UID);
  await index.updateSynonyms(synonyms).waitTask();
}

function sortOrderOf(sort: CatalogSortMode | undefined): string[] | undefined {
  switch (sort) {
    case 'popular':
      return ['popularityScore:desc', 'createdAtTs:desc'];
    case 'newest':
      return ['createdAtTs:desc'];
    case 'price_asc':
      return ['minPriceIdr:asc'];
    case 'price_desc':
      return ['minPriceIdr:desc'];
    default:
      return undefined;
  }
}

export async function searchCatalog(
  client: Meilisearch,
  params: CatalogSearchParams,
): Promise<CatalogSearchResponse> {
  const page = Math.max(1, params.page ?? 1);
  const limit = Math.min(48, Math.max(1, params.limit ?? 18));
  const offset = (page - 1) * limit;
  const filters = buildFilterExpression(params);
  const sort = sortOrderOf(params.sort);

  const index = client.index<CatalogSearchDocument>(CATALOG_INDEX_UID);
  const res = await index.search(params.q?.trim() ?? '', {
    ...(filters.length > 0 ? { filter: filters } : {}),
    ...(sort ? { sort } : {}),
    limit,
    offset,
    facets: ['categorySlugs', 'recommendedMaterials', 'sizeClass', 'purpose', 'designSource', 'licenseType'],
  });

  return {
    hits: res.hits,
    total: res.estimatedTotalHits ?? res.hits.length,
    page,
    limit,
    facets: (res.facetDistribution ?? {}) as Record<string, Record<string, number>>,
  };
}
