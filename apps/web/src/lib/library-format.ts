import type { LibraryQuery } from '@/lib/server/library.ts';

/** Formats an Indonesian Rupiah integer without prefix (e.g. `25000` -> `25.000`). */
export function formatIdr(amount: number): string {
  return new Intl.NumberFormat('id-ID').format(Math.round(amount));
}

/** Splits print duration in seconds into `{ hours, minutes }`. */
export function splitDuration(seconds: number): { hours: number; minutes: number } {
  if (!Number.isFinite(seconds) || seconds <= 0) return { hours: 0, minutes: 0 };
  const totalMinutes = Math.max(1, Math.round(seconds / 60));
  return {
    hours: Math.floor(totalMinutes / 60),
    minutes: totalMinutes % 60,
  };
}

/** Returns the internal streaming URL for a curated catalog photo or GLB preview. */
export function catalogMediaUrl(storageKey: string): string {
  return `/api/catalog/media?key=${encodeURIComponent(storageKey)}`;
}

/** Serializes non-default `/library` filters into URLSearchParams query string (without leading `?`). */
export function buildLibraryQueryString(q: Partial<LibraryQuery>): string {
  const sp = new URLSearchParams();
  if (q.q?.trim()) sp.set('q', q.q.trim());
  if (q.kategori) sp.set('kategori', q.kategori);
  if (q.material) sp.set('material', q.material);
  if (typeof q.hargaMin === 'number') sp.set('hargaMin', String(q.hargaMin));
  if (typeof q.hargaMax === 'number') sp.set('hargaMax', String(q.hargaMax));
  if (typeof q.maksJam === 'number') sp.set('maksJam', String(q.maksJam));
  if (q.ukuran) sp.set('ukuran', q.ukuran);
  if (typeof q.skala === 'boolean') sp.set('skala', String(q.skala));
  if (typeof q.support === 'boolean') sp.set('support', String(q.support));
  if (q.rakitan) sp.set('rakitan', q.rakitan);
  if (q.fungsi) sp.set('fungsi', q.fungsi);
  if (q.sumber) sp.set('sumber', q.sumber);
  if (q.lisensi) sp.set('lisensi', q.lisensi);
  const defaultSort = q.q?.trim() ? 'relevansi' : 'populer';
  if (q.urut && q.urut !== defaultSort) sp.set('urut', q.urut);
  if (typeof q.halaman === 'number' && q.halaman > 1) sp.set('halaman', String(q.halaman));
  if (typeof q.batas === 'number' && q.batas !== 18) sp.set('batas', String(q.batas));
  return sp.toString();
}
