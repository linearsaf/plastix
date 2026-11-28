export {
  buildFilterExpression,
  buildSynonymsMap,
  CATALOG_INDEX_UID,
  type CatalogSearchDocument,
  type CatalogSearchParams,
  type CatalogSearchResponse,
  type CatalogSortMode,
  createMeiliClient,
  DEFAULT_ID_EN_SYNONYMS,
  ensureCatalogIndex,
  indexCatalogDocuments,
  type MeiliClient,
  removeCatalogDocument,
  searchCatalog,
  updateCatalogSynonyms,
} from './meilisearch.ts';
export { buildCatalogDocument, reindexCatalog, syncCatalogItem } from './sync.ts';
