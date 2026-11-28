'use client';

import { type Dispatch, useEffect, useRef } from 'react';
import { takeHandedOffFiles } from '@/lib/workspace/file-store.ts';
import { type Action, type Defaults, type Item, jobIdOf, restoredItem } from '@/lib/workspace/items.ts';

const JOB_ID = /^slice-[0-9a-f]{40}$/;
// The server checks it is an active filament of the job's material; here only its shape.
const FILAMENT_ID = /^[A-Za-z0-9-]{1,64}$/;

/** `o=` entry per item, aligned with `q=`: `<filamentId>:<quantity>`, the filament may be empty. */
function readPricing(entry: string | undefined): {
  filamentId?: string;
  filamentIds?: string[];
  quantity?: number;
} {
  const [rawIds = '', quantity = ''] = (entry ?? '').split(':');
  const ids = rawIds.split('~').filter((id) => FILAMENT_ID.test(id));
  const count = Number(quantity);
  return {
    ...(ids.length === 1 && ids[0] ? { filamentId: ids[0] } : {}),
    ...(ids.length > 1 ? { filamentId: ids[0], filamentIds: ids.slice(0, 4) } : {}),
    ...(Number.isInteger(count) && count >= 1 && { quantity: count }),
  };
}

export interface QuoteUrlOptions {
  items: readonly Item[];
  dispatch: Dispatch<Action>;
  defaults: () => Defaults;
  /** Files handed over from the homepage. */
  onFiles: (files: File[]) => void;
  onRestored: (firstKey: string) => void;
}

/**
 * On arrival: the homepage's files, or else the quotes named in `?q=` (comma-separated job ids in
 * item order) as items without a file, with the colour and quantity of `&o=` (one
 * `<filamentId>:<quantity>` per job, same order), so the restored price is the one that was
 * chosen. Afterwards both follow the items; an item between two quotes keeps its last job there,
 * so a reload always finds something. The URL is replaced through the History API, which Next.js
 * keeps in step with its router.
 */
export function useQuoteUrl({ items, dispatch, defaults, onFiles, onRestored }: QuoteUrlOptions): {
  forget: (key: string) => void;
} {
  const lastJob = useRef(new Map<string, string>());
  const arrival = useRef({ defaults, onFiles, onRestored });
  arrival.current = { defaults, onFiles, onRestored };

  useEffect(() => {
    const files = takeHandedOffFiles();
    if (files.length > 0) {
      arrival.current.onFiles(files);
      return;
    }
    const params = new URLSearchParams(window.location.search);
    const pricing = (params.get('o') ?? '').split(',');
    const seen = new Set<string>();
    const restored = (params.get('q') ?? '')
      .split(',')
      .map((id, i) => ({ id, pricing: readPricing(pricing[i]) }))
      .filter(({ id }) => JOB_ID.test(id) && !seen.has(id) && Boolean(seen.add(id)))
      .map(({ id, pricing: chosen }) => restoredItem(id, arrival.current.defaults(), chosen));
    if (restored.length === 0) return;
    dispatch({ type: 'add', items: restored });
    if (restored[0]) arrival.current.onRestored(restored[0].key);
  }, [dispatch]);

  useEffect(() => {
    const kept = items
      .map((item) => {
        const id = jobIdOf(item);
        if (id) lastJob.current.set(item.key, id);
        const slotIds = (item.slotFilamentIds ?? []).filter((id): id is string => Boolean(id));
        const idsPart = slotIds.length > 1 ? slotIds.join('~') : (item.filamentId ?? '');
        return {
          id: id ?? lastJob.current.get(item.key),
          pricing: `${idsPart}:${item.quantity}`,
        };
      })
      .filter((entry): entry is { id: string; pricing: string } => entry.id !== undefined);
    const url = new URL(window.location.href);
    url.search =
      kept.length > 0
        ? `?q=${kept.map((k) => k.id).join(',')}&o=${kept.map((k) => k.pricing).join(',')}`
        : '';
    if (url.href !== window.location.href) window.history.replaceState(null, '', url);
  }, [items]);

  return { forget: (key) => lastJob.current.delete(key) };
}
