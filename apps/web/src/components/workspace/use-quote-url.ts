'use client';

import { type Dispatch, useEffect, useRef } from 'react';
import { takeHandedOffFiles } from '@/lib/workspace/file-store.ts';
import { type Action, type Defaults, type Item, jobIdOf, restoredItem } from '@/lib/workspace/items.ts';

const JOB_ID = /^slice-[0-9a-f]{40}$/;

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
 * item order) as items without a file. Afterwards `?q=` follows the items' jobs; an item between
 * two quotes keeps its last job there, so a reload always finds something. The URL is replaced
 * through the History API, which Next.js keeps in step with its router.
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
    const ids = (new URLSearchParams(window.location.search).get('q') ?? '')
      .split(',')
      .filter((id) => JOB_ID.test(id));
    if (ids.length === 0) return;
    const restored = [...new Set(ids)].map((id) => restoredItem(id, arrival.current.defaults()));
    dispatch({ type: 'add', items: restored });
    if (restored[0]) arrival.current.onRestored(restored[0].key);
  }, [dispatch]);

  useEffect(() => {
    const ids = items
      .map((item) => {
        const id = jobIdOf(item);
        if (id) lastJob.current.set(item.key, id);
        return id ?? lastJob.current.get(item.key);
      })
      .filter((id): id is string => id !== undefined);
    const url = new URL(window.location.href);
    url.search = ids.length > 0 ? `?q=${ids.join(',')}` : '';
    if (url.href !== window.location.href) window.history.replaceState(null, '', url);
  }, [items]);

  return { forget: (key) => lastJob.current.delete(key) };
}
