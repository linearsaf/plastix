'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ModelLoadErrorCode } from '@/lib/model/parse-core.ts';
import type { ModelErrorInfo } from '@/lib/model-state.ts';
import type { ItemSource } from '@/lib/workspace/items.ts';
import type { IntakeMode, ParsedModel } from '@/lib/workspace/pipeline.ts';

type Pipeline = typeof import('@/lib/workspace/pipeline.ts');

const LOAD_ERRORS: readonly ModelLoadErrorCode[] = [
  'unsupported-format',
  'too-large',
  'parse-failed',
  'empty-geometry',
  'too-many-colors',
];

function loadError(cause: unknown, file: File): ModelErrorInfo {
  const code = (cause as { code?: unknown } | null)?.code;
  return {
    code: LOAD_ERRORS.includes(code as ModelLoadErrorCode) ? (code as ModelLoadErrorCode) : 'parse-failed',
    name: file.name,
    bytes: file.size,
  };
}

export interface Intake {
  pipeline: Pipeline | undefined;
  /** Files waiting for the rights box (handed over from the homepage). */
  waiting: string[];
  /** The file being read. */
  reading: string | undefined;
  /** A multi-object 3MF waiting for "pisah" / "bersama". */
  choice: { name: string; count: number } | undefined;
  error: ModelErrorInfo | undefined;
  /** Queue files; `replace` puts the first resulting item in that item's place. */
  add: (files: readonly File[], replace?: string) => void;
  choose: (mode: IntakeMode) => void;
  cancelChoice: () => void;
  dismissError: () => void;
}

export interface IntakeResult {
  sources: { name: string; source: ItemSource }[];
  replace?: string | undefined;
}

/**
 * Turns files into item sources, one file at a time and only once the rights statement is ticked:
 * read in the parse worker (the pipeline module loads with the first file), then for a 3MF with
 * several objects the visitor's choice, then `onSources`.
 */
export function useIntake(rightsConfirmed: boolean, onSources: (result: IntakeResult) => void): Intake {
  const [queue, setQueue] = useState<{ file: File; replace?: string | undefined }[]>([]);
  const [pipeline, setPipeline] = useState<Pipeline>();
  const [reading, setReading] = useState<string>();
  const [pending, setPending] = useState<{ file: File; parsed: ParsedModel; replace?: string | undefined }>();
  const [error, setError] = useState<ModelErrorInfo>();
  const [busy, setBusy] = useState(false);
  // Strict Mode runs a mount effect twice with the same state: never read one file twice.
  const started = useRef(new WeakSet<File>());
  const deliver = useRef(onSources);
  deliver.current = onSources;

  const add = useCallback((files: readonly File[], replace?: string) => {
    setError(undefined);
    setQueue((current) => [
      ...current,
      ...files.map((file, i) => ({ file, replace: i === 0 ? replace : undefined })),
    ]);
  }, []);

  useEffect(() => {
    if (!rightsConfirmed || busy || pending || queue.length === 0) return;
    const [next, ...rest] = queue;
    if (!next || started.current.has(next.file)) return;
    started.current.add(next.file);
    setBusy(true);
    setQueue(rest);
    setReading(next.file.name);
    void (async () => {
      try {
        const module = pipeline ?? (await import('@/lib/workspace/pipeline.ts'));
        if (!pipeline) setPipeline(() => module);
        const parsed = await module.parseModel(next.file);
        if (parsed.format === '3mf' && parsed.objects.length > 1) {
          setPending({ file: next.file, parsed, replace: next.replace });
        } else {
          deliver.current({
            sources: await module.sourcesFrom(next.file, parsed, 'single'),
            replace: next.replace,
          });
        }
      } catch (cause) {
        setError(loadError(cause, next.file));
      } finally {
        setBusy(false);
        setReading(undefined);
      }
    })();
  }, [rightsConfirmed, busy, queue, pending, pipeline]);

  const choose = useCallback(
    (mode: IntakeMode) => {
      if (!pending || !pipeline) return;
      setPending(undefined);
      void pipeline
        .sourcesFrom(pending.file, pending.parsed, mode)
        .then((sources) => deliver.current({ sources, replace: pending.replace }))
        .catch((cause: unknown) => setError(loadError(cause, pending.file)));
    },
    [pending, pipeline],
  );

  return {
    pipeline,
    waiting: rightsConfirmed ? [] : queue.map((q) => q.file.name),
    reading,
    choice: pending ? { name: pending.file.name, count: pending.parsed.objects.length } : undefined,
    error,
    add,
    choose,
    cancelChoice: () => setPending(undefined),
    dismissError: () => setError(undefined),
  };
}
