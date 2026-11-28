import { assertSafeStorageKey } from '@plastix/storage';
import { getStorage } from '@/lib/server/storage.ts';

export const dynamic = 'force-dynamic';

const CONTENT_TYPES: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.glb': 'model/gltf-binary',
};

function mediaContentType(key: string): string | null {
  const match = /\.[a-z0-9]+$/i.exec(key);
  if (!match) return null;
  return CONTENT_TYPES[match[0].toLowerCase()] ?? null;
}

export async function serveCatalogMedia(request: Request, storage = getStorage().driver): Promise<Response> {
  const rawKey = new URL(request.url).searchParams.get('key') ?? '';
  let safeKey: string;
  try {
    safeKey = assertSafeStorageKey(rawKey);
  } catch {
    return new Response(null, { status: 400 });
  }

  if (!safeKey.startsWith('catalog/') && !safeKey.startsWith('previews/')) {
    return new Response(null, { status: 403 });
  }

  const contentType = mediaContentType(safeKey);
  if (!contentType) {
    return new Response(null, { status: 403 });
  }

  const head = await storage.headObject(safeKey);
  if (!head.exists) {
    return new Response(null, { status: 404 });
  }

  const body = await storage.getObjectBuffer(safeKey);
  return new Response(new Uint8Array(body), {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Cache-Control': 'public, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export async function GET(request: Request) {
  return serveCatalogMedia(request);
}
