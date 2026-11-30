import type { SliceProgress } from '@taktils/queue';
import { ensureAnonymousSession } from '@/lib/auth/client.ts';
import type { Catalog } from '@/lib/server/catalog.ts';
import type { QuoteResult, QuoteSnapshot } from '@/lib/server/quotes.ts';

/*
 * The upload workspace's side of the upload and quote APIs. Every failure is a `WorkspaceError`
 * carrying the server's reason code (or `network`), which the UI maps to a bilingual message.
 */

export type { Catalog, CatalogFilament, CatalogMaterial, CatalogPreset } from '@/lib/server/catalog.ts';
export type { QuoteCheck, QuoteResult, QuoteSnapshot } from '@/lib/server/quotes.ts';
export type { SliceProgress };

export class WorkspaceError extends Error {
  readonly code: string;
  readonly status: number;
  constructor(code: string, status = 0) {
    super(code);
    this.name = 'WorkspaceError';
    this.code = code;
    this.status = status;
  }
}

const isAbort = (error: unknown) => error instanceof DOMException && error.name === 'AbortError';

async function call(input: string, init: RequestInit = {}): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(input, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...init.headers },
    });
  } catch (error) {
    if (isAbort(error)) throw error;
    throw new WorkspaceError('network');
  }
  if (response.ok) return response;
  const body = (await response.json().catch(() => null)) as { reason?: unknown } | null;
  throw new WorkspaceError(typeof body?.reason === 'string' ? body.reason : 'unknown', response.status);
}

export async function fetchCatalog(signal?: AbortSignal): Promise<Catalog> {
  return (await call('/api/catalog/materials', { signal: signal ?? null })).json() as Promise<Catalog>;
}

/** The PUT to the signed target, through XHR: fetch reports no upload progress. */
function put(
  target: { url: string; headers: Record<string, string> },
  file: Blob,
  onProgress: (fraction: number) => void,
  signal: AbortSignal | undefined,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', target.url);
    for (const [name, value] of Object.entries(target.headers)) xhr.setRequestHeader(name, value);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) onProgress(event.loaded / event.total);
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) return resolve();
      let reason = 'upload_failed';
      try {
        const body = JSON.parse(xhr.responseText) as { reason?: unknown };
        if (typeof body.reason === 'string') reason = body.reason;
      } catch {
        // S3 answers XML; the code above is enough.
      }
      reject(new WorkspaceError(reason, xhr.status));
    };
    xhr.onerror = () => reject(new WorkspaceError('network'));
    const abort = () => xhr.abort();
    xhr.onabort = () => reject(new DOMException('Aborted', 'AbortError'));
    signal?.addEventListener('abort', abort, { once: true });
    xhr.onloadend = () => signal?.removeEventListener('abort', abort);
    xhr.send(file);
  });
}

export interface UploadOptions {
  sha256: string;
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
}

/** Registers, sends and completes one file; returns its `modelFileId`. Anonymous sessions are made here. */
export async function uploadModel(file: File, options: UploadOptions): Promise<string> {
  await ensureAnonymousSession();
  const format = file.name.toLowerCase().split('.').pop() ?? '';
  const created = (await (
    await call('/api/uploads', {
      method: 'POST',
      signal: options.signal ?? null,
      body: JSON.stringify({
        filename: file.name,
        sizeBytes: file.size,
        sha256: options.sha256,
        format,
        rightsConfirmed: true,
      }),
    })
  ).json()) as { modelFileId: string; upload: { url: string; headers: Record<string, string> } };
  await put(created.upload, file, options.onProgress ?? (() => {}), options.signal);
  await call(`/api/uploads/${created.modelFileId}/complete`, {
    method: 'POST',
    signal: options.signal ?? null,
  });
  options.onProgress?.(1);
  return created.modelFileId;
}

export interface QuoteRequest {
  modelFileId: string;
  materialCode: string;
  presetCode: string;
  nozzleMm: number;
  scaleFactorBp: number;
  rotationDeg: [number, number, number];
}

export async function requestQuote(body: QuoteRequest, signal?: AbortSignal): Promise<string> {
  const response = await call('/api/quotes', {
    method: 'POST',
    body: JSON.stringify(body),
    signal: signal ?? null,
  });
  return ((await response.json()) as { jobId: string }).jobId;
}

export interface Pricing {
  filamentId?: string | undefined;
  filamentIds?: readonly string[] | undefined;
  quantity: number;
}

function pricingQuery({ filamentId, filamentIds, quantity }: Pricing): string {
  const params = new URLSearchParams({ quantity: String(quantity) });
  if (filamentIds && filamentIds.length > 0) params.set('filamentIds', filamentIds.join(','));
  else if (filamentId) params.set('filamentId', filamentId);
  return params.toString();
}

/** The job's state, or `null` when it is gone (finished jobs expire after at most an hour). */
export async function readQuote(
  jobId: string,
  pricing: Pricing,
  signal?: AbortSignal,
): Promise<QuoteSnapshot | null> {
  try {
    const response = await call(`/api/quotes/${jobId}?${pricingQuery(pricing)}`, { signal: signal ?? null });
    return (await response.json()) as QuoteSnapshot;
  } catch (error) {
    if (error instanceof WorkspaceError && error.status === 404) return null;
    throw error;
  }
}

export interface QuoteStreamHandlers {
  onProgress: (progress: SliceProgress) => void;
  onDone: (result: QuoteResult) => void;
  onFailed: (reason: string) => void;
  /** The connection dropped before an answer; the caller re-reads the job. */
  onLost: () => void;
}

/** Live progress over SSE; returns a function that closes the stream. */
export function streamQuote(jobId: string, pricing: Pricing, handlers: QuoteStreamHandlers): () => void {
  const source = new EventSource(`/api/quotes/${jobId}/events?${pricingQuery(pricing)}`);
  let finished = false;
  const finish = () => {
    finished = true;
    source.close();
  };
  source.addEventListener('progress', (event) => {
    handlers.onProgress(JSON.parse((event as MessageEvent<string>).data) as SliceProgress);
  });
  source.addEventListener('done', (event) => {
    finish();
    handlers.onDone(JSON.parse((event as MessageEvent<string>).data) as QuoteResult);
  });
  source.addEventListener('failed', (event) => {
    finish();
    const data = JSON.parse((event as MessageEvent<string>).data) as { reason?: string };
    handlers.onFailed(data.reason ?? 'slicing_failed');
  });
  source.onerror = () => {
    if (finished) return;
    finish();
    handlers.onLost();
  };
  return () => {
    finished = true;
    source.close();
  };
}
