import { can, type Permission } from '@taktils/auth/roles';
import { getDb, getSession } from '@/lib/auth/server.ts';
import {
  AdminCatalogInputError,
  type CreateCatalogInput,
  createCatalogItem,
  listAdminCatalog,
} from '@/lib/server/admin-catalog.ts';
import { getSliceQueue } from '@/lib/server/queue.ts';
import { getStorage } from '@/lib/server/storage.ts';

export const dynamic = 'force-dynamic';

async function checkStaff(permission: Permission) {
  const session = await getSession();
  if (!session) return { error: Response.json({ reason: 'unauthenticated' }, { status: 401 }) };
  if (!can(session.user.role, permission)) {
    return { error: Response.json({ reason: 'forbidden' }, { status: 403 }) };
  }
  return { session };
}

export async function GET() {
  const auth = await checkStaff({ catalog: ['read'] });
  if (auth.error) return auth.error;
  return Response.json({ items: await listAdminCatalog(getDb()) });
}

export async function POST(request: Request) {
  const auth = await checkStaff({ catalog: ['write'] });
  if (auth.error) return auth.error;

  const form = await request.formData().catch(() => null);
  if (!form) return Response.json({ reason: 'invalid_request' }, { status: 400 });

  const modelBlob = form.get('modelFile');
  if (!(modelBlob instanceof File) || modelBlob.size === 0) {
    return Response.json({ reason: 'invalid_request', message: 'File model wajib diisi.' }, { status: 400 });
  }

  const title = String(form.get('title') ?? '').trim();
  const description = String(form.get('description') ?? '').trim();
  const primaryCategoryId = String(form.get('primaryCategoryId') ?? '').trim();
  if (!title || !description || !primaryCategoryId) {
    return Response.json(
      { reason: 'invalid_request', message: 'Judul, deskripsi, dan kategori wajib diisi.' },
      { status: 400 },
    );
  }

  const proofBlob = form.get('proofFile');
  const photoBlobs = form.getAll('photos').filter((v): v is File => v instanceof File && v.size > 0);
  const materialsRaw = form.getAll('allowedMaterialCodes').map(String).filter(Boolean);
  const designSource = String(form.get('designSource') ?? 'SAF_OWNED') as CreateCatalogInput['designSource'];
  const licenseType = String(form.get('licenseType') ?? 'SAF_OWNED') as CreateCatalogInput['license']['type'];

  try {
    const result = await createCatalogItem(
      getDb(),
      getStorage().driver,
      getSliceQueue(),
      auth.session.user.id,
      {
        title,
        titleEn: String(form.get('titleEn') ?? '').trim() || null,
        slug: String(form.get('slug') ?? '').trim() || undefined,
        description,
        descriptionEn: String(form.get('descriptionEn') ?? '').trim() || null,
        primaryCategoryId,
        secondaryCategoryId: String(form.get('secondaryCategoryId') ?? '').trim() || null,
        tags: String(form.get('tags') ?? '')
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        allowedMaterialCodes:
          materialsRaw.length > 0 ? (materialsRaw as CreateCatalogInput['allowedMaterialCodes']) : ['PLA'],
        sizeClass: String(form.get('sizeClass') ?? 'M') as 'S' | 'M' | 'L',
        isScalable: form.get('isScalable') !== 'false',
        needsSupport: form.get('needsSupport') === 'true',
        assemblyType:
          String(form.get('assemblyType') ?? 'SINGLE_PART') === 'MULTI_PART' ? 'MULTI_PART' : 'SINGLE_PART',
        purpose: String(form.get('purpose') ?? 'FUNCTIONAL') === 'DECORATIVE' ? 'DECORATIVE' : 'FUNCTIONAL',
        designSource,
        ipCleared: form.get('ipCleared') === 'true',
        noFoodSafeClaim: form.get('noFoodSafeClaim') === 'true',
        license: {
          type: licenseType,
          creatorName: String(form.get('creatorName') ?? '').trim() || null,
          originalTitle: String(form.get('originalTitle') ?? '').trim() || null,
          sourceUrl: String(form.get('sourceUrl') ?? '').trim() || null,
          licenseVersion: String(form.get('licenseVersion') ?? '').trim() || null,
          retrievedAt: String(form.get('retrievedAt') ?? '').trim() || null,
          isModified: form.get('isModified') === 'true',
          modificationNotes: String(form.get('modificationNotes') ?? '').trim() || null,
          ...(proofBlob instanceof File && proofBlob.size > 0
            ? { proofFile: { name: proofBlob.name, bytes: new Uint8Array(await proofBlob.arrayBuffer()) } }
            : {}),
        },
        modelFile: { name: modelBlob.name, bytes: new Uint8Array(await modelBlob.arrayBuffer()) },
        photos: await Promise.all(
          photoBlobs.map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) })),
        ),
      },
    );
    return Response.json(result, { status: 201 });
  } catch (error) {
    if (error instanceof AdminCatalogInputError) {
      return Response.json({ reason: 'invalid_request', message: error.message }, { status: 400 });
    }
    throw error;
  }
}
