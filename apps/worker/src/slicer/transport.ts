import type { z } from 'zod';
import {
  type AssessAndSliceInput,
  type AssessAndSliceResult,
  assessAndSliceResponse,
  errorResponse,
  healthResponse,
  type MakePreviewInput,
  type MakePreviewResult,
  makePreviewResponse,
  makePreviewToWire,
  type SlicerHealth,
  toWire,
} from './protocol.ts';

export type SlicerTransportErrorCode = 'unreachable' | 'protocol' | 'timeout' | 'remote';

/** The only error the worker retries: the sandbox could not be asked or did not answer properly. */
export class SlicerTransportError extends Error {
  readonly code: SlicerTransportErrorCode;

  constructor(code: SlicerTransportErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'SlicerTransportError';
    this.code = code;
  }
}

export interface SlicerTransport {
  health(signal?: AbortSignal): Promise<SlicerHealth>;
  assessAndSlice(req: AssessAndSliceInput, signal?: AbortSignal): Promise<AssessAndSliceResult>;
  makePreview(req: MakePreviewInput, signal?: AbortSignal): Promise<MakePreviewResult>;
}

export const MAX_RESPONSE_BYTES = 4 * 1024 * 1024;
const HEALTH_TIMEOUT_MS = 30_000;
const DEFAULT_GRACE_MS = 30_000;

/** One request line out, one response line back; subclasses provide the channel. */
export abstract class LineTransport implements SlicerTransport {
  readonly graceMs: number;

  constructor(graceMs = DEFAULT_GRACE_MS) {
    this.graceMs = graceMs;
  }

  protected abstract exchange(line: string, timeoutMs: number, signal?: AbortSignal): Promise<string>;

  async health(signal?: AbortSignal): Promise<SlicerHealth> {
    return this.#call({ action: 'health' }, healthResponse, HEALTH_TIMEOUT_MS, signal);
  }

  async assessAndSlice(req: AssessAndSliceInput, signal?: AbortSignal): Promise<AssessAndSliceResult> {
    return this.#call(toWire(req), assessAndSliceResponse, req.timeoutSeconds * 1000 + this.graceMs, signal);
  }

  async makePreview(req: MakePreviewInput, signal?: AbortSignal): Promise<MakePreviewResult> {
    return this.#call(makePreviewToWire(req), makePreviewResponse, HEALTH_TIMEOUT_MS, signal);
  }

  async #call<S extends z.ZodType>(payload: object, schema: S, timeoutMs: number, signal?: AbortSignal) {
    const raw = await this.exchange(`${JSON.stringify(payload)}\n`, timeoutMs, signal);
    let json: unknown;
    try {
      json = JSON.parse(raw);
    } catch (cause) {
      throw new SlicerTransportError('protocol', 'Sandbox answered with invalid JSON', { cause });
    }
    const failed = errorResponse.safeParse(json);
    if (failed.success) throw new SlicerTransportError('remote', `Sandbox error: ${failed.data.error}`);
    const parsed = schema.safeParse(json);
    if (!parsed.success) {
      throw new SlicerTransportError('protocol', `Unexpected sandbox response: ${parsed.error.message}`);
    }
    return parsed.data as z.output<S>;
  }
}
