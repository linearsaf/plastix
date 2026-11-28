import { CatalogAdmin } from '@/components/admin/catalog-admin.tsx';
import { getDb, requireSession } from '@/lib/auth/server.ts';
import { type PageProps, pageLocale, privatePageMetadata } from '@/lib/page-params.ts';
import { listAdminCatalog, listSearchMisses } from '@/lib/server/admin-catalog.ts';
import { listCategoriesTree } from '@/lib/server/library.ts';

export const dynamic = 'force-dynamic';

export const generateMetadata = ({ params }: PageProps) => privatePageMetadata(params, 'adminCatalog.title');

export default async function AdminCatalogPage({ params }: PageProps) {
  await pageLocale(params);
  await requireSession('/admin/catalog', { staff: true, permission: { catalog: ['read'] } });
  const db = getDb();
  const [items, categories, misses] = await Promise.all([
    listAdminCatalog(db),
    listCategoriesTree(db),
    listSearchMisses(db, 50),
  ]);

  return (
    <main id="main" className="mx-auto flex w-full max-w-[1280px] flex-col gap-6 px-4 pt-8 pb-20 sm:px-10">
      <CatalogAdmin
        initialItems={items}
        categories={categories}
        initialMisses={misses.map((m) => ({
          id: m.id,
          normalizedQuery: m.normalizedQuery,
          hitCount: m.hitCount,
          lastSearchedAt: m.lastSearchedAt.toISOString(),
        }))}
      />
    </main>
  );
}
