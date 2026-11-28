'use client';

import { type Dispatch, useEffect, useRef } from 'react';
import { readQuote, requestQuote, streamQuote, uploadModel, WorkspaceError } from '@/lib/workspace/api.ts';
import { type Action, type Item, jobIdOf, NOZZLE_MM, sliceKey, totalScaleBp } from '@/lib/workspace/items.ts';

/** Orientation, scale, material and preset settle this long before a new slice is asked for. */
export const REQUOTE_DEBOUNCE_MS = 400;
/** Colour and quantity only re-read the price; a short pause still spares a request per keystroke. */
const REPRICE_DEBOUNCE_MS = 150;
/** A dropped SSE connection is re-read after this, a few times. */
const RECONNECT_MS = 1_500;
const MAX_RECONNECTS = 5;

const isAbort = (error: unknown) => error instanceof DOMException && error.name === 'AbortError';
const codeOf = (error: unknown) => (error instanceof WorkspaceError ? error.code : 'unknown');

/**
 * Drives one item through the APIs: upload once the file is read (the rights box is already
 * ticked), a new `POST /api/quotes` whenever something that changes the slice changes (debounced;
 * the previous request is aborted), and for the current job the price read and live progress for
 * the chosen colour and quantity. A finished job that has expired (404) is asked for again, which
 * the slice cache answers at once, when the file is still here; otherwise the item says so.
 */
export function useItemDriver(item: Item, dispatch: Dispatch<Action>): void {
  const latest = useRef(item);
  latest.current = item;
  const { key } = item;

  // Upload: once per file (and again after "Coba lagi").
  const wantsUpload = Boolean(item.source) && !item.modelFileId && item.upload.state !== 'error';
  const source = item.source;
  useEffect(() => {
    if (!wantsUpload || !source) return;
    const controller = new AbortController();
    dispatch({ type: 'uploading', key, fraction: 0 });
    uploadModel(source.file, {
      sha256: source.sha256,
      signal: controller.signal,
      onProgress: (fraction) => dispatch({ type: 'uploading', key, fraction }),
    })
      .then((modelFileId) => dispatch({ type: 'uploaded', key, modelFileId }))
      .catch((error: unknown) => {
        if (!isAbort(error)) dispatch({ type: 'uploadFailed', key, code: codeOf(error) });
      });
    return () => controller.abort();
  }, [wantsUpload, source, key, dispatch]);

  // A new slice whenever its inputs change. The panel shows "requesting" at once; the POST waits.
  const slice = sliceKey(item);
  useEffect(() => {
    if (!slice) return;
    const current = latest.current;
    const { modelFileId } = current;
    if (!modelFileId) return;
    dispatch({ type: 'requesting', key });
    const controller = new AbortController();
    const timer = setTimeout(() => {
      requestQuote(
        {
          modelFileId,
          materialCode: current.materialCode,
          presetCode: current.presetCode,
          nozzleMm: NOZZLE_MM,
          scaleFactorBp: totalScaleBp(current),
          rotationDeg: current.rotation,
        },
        controller.signal,
      )
        .then((jobId) => dispatch({ type: 'started', key, jobId }))
        .catch((error: unknown) => {
          if (!isAbort(error)) dispatch({ type: 'failed', key, code: codeOf(error) });
        });
    }, REQUOTE_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [slice, key, dispatch]);

  // The current job: read it, then follow it live until it finishes; colour/quantity re-read it.
  const jobId = item.quote.state === 'slicing' || item.quote.state === 'done' ? jobIdOf(item) : undefined;
  const { filamentId, quantity } = item;
  const slotIdsKey = (item.slotFilamentIds ?? []).filter((id): id is string => Boolean(id)).join(',');
  const firstRead = useRef(true);
  useEffect(() => {
    if (!jobId) return;
    const slotIds = slotIdsKey ? slotIdsKey.split(',') : [];
    const pricing =
      slotIds.length > 1 ? { filamentId, filamentIds: slotIds, quantity } : { filamentId, quantity };
    const controller = new AbortController();
    let closeStream = () => {};
    let timer: ReturnType<typeof setTimeout> | undefined;
    let alive = true;

    const follow = async (attempt: number) => {
      let snapshot: Awaited<ReturnType<typeof readQuote>>;
      try {
        snapshot = await readQuote(jobId, pricing, controller.signal);
      } catch (error) {
        if (isAbort(error) || !alive) return;
        if (codeOf(error) === 'network' && attempt < MAX_RECONNECTS) {
          timer = setTimeout(() => void follow(attempt + 1), RECONNECT_MS);
        } else dispatch({ type: 'failed', key, jobId, code: codeOf(error) });
        return;
      }
      if (!alive) return;
      // After a reload: the job tells what it sliced, so a re-pick asks for the same slice.
      const current = latest.current;
      if (snapshot?.request && !current.source && !current.fromQuote) {
        dispatch({ type: 'restore', key, request: snapshot.request });
      }
      if (!snapshot) {
        if (latest.current.modelFileId) dispatch({ type: 'requote', key });
        else dispatch({ type: 'expired', key, jobId });
        return;
      }
      if (snapshot.state === 'done' && snapshot.result) {
        dispatch({ type: 'done', key, jobId, result: snapshot.result });
        return;
      }
      if (snapshot.state === 'failed') {
        dispatch({ type: 'failed', key, jobId, code: snapshot.reason ?? 'slicing_failed' });
        return;
      }
      if (snapshot.progress) dispatch({ type: 'progress', key, jobId, progress: snapshot.progress });
      closeStream = streamQuote(jobId, pricing, {
        onProgress: (progress) => dispatch({ type: 'progress', key, jobId, progress }),
        onDone: (result) => dispatch({ type: 'done', key, jobId, result }),
        onFailed: (code) => dispatch({ type: 'failed', key, jobId, code }),
        onLost: () => {
          if (!alive) return;
          if (attempt < MAX_RECONNECTS) timer = setTimeout(() => void follow(attempt + 1), RECONNECT_MS);
          else dispatch({ type: 'failed', key, jobId, code: 'network' });
        },
      });
    };

    // A price re-read (colour, quantity) keeps the figures and marks them as updating.
    const repricing = latest.current.quote.state === 'done';
    if (repricing) dispatch({ type: 'repricing', key });
    const start = firstRead.current || !repricing ? 0 : REPRICE_DEBOUNCE_MS;
    firstRead.current = false;
    const delay = setTimeout(() => void follow(0), start);
    return () => {
      alive = false;
      clearTimeout(delay);
      if (timer) clearTimeout(timer);
      controller.abort();
      closeStream();
    };
  }, [jobId, filamentId, slotIdsKey, quantity, key, dispatch]);
}

/** A renderless driver per item, so each item's effects live and die with it. */
export function ItemDriver({ item, dispatch }: { item: Item; dispatch: Dispatch<Action> }) {
  useItemDriver(item, dispatch);
  return null;
}
