import type { Readable } from 'node:stream';

export interface UploadTarget {
  url: string;
  method: 'PUT';
  /** Headers the client must send unchanged; Content-Type is part of the signature. */
  headers: Record<string, string>;
  storageKey: string;
  expiresAt: string;
}

export type StorageObjectHead = { exists: false } | { exists: true; sizeBytes: number; contentType?: string | undefined };

export interface StorageDriver {
  readonly driverName: 'fs' | 's3';
  getUploadTarget(params: {
    key: string;
    contentType: string;
    maxBytes: number;
    expiresSeconds?: number;
  }): Promise<UploadTarget>;
  getDownloadUrl(params: { key: string; expiresSeconds?: number; downloadFilename?: string }): Promise<string>;
  putObject(params: { key: string; body: Buffer | Uint8Array | Readable; contentType?: string }): Promise<void>;
  getObjectBuffer(key: string): Promise<Buffer>;
  getObjectStream(key: string): Promise<Readable>;
  headObject(key: string): Promise<StorageObjectHead>;
  deleteObject(key: string): Promise<void>;
  listKeys(prefix?: string): Promise<string[]>;
}

/** Default lifetime of a signed URL. */
export const DEFAULT_URL_TTL_SECONDS = 900;
