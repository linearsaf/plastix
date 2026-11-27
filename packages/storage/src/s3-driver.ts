import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { Readable } from 'node:stream';
import { contentDisposition } from './content-disposition.ts';
import { assertSafeStorageKey } from './keys.ts';
import { DEFAULT_URL_TTL_SECONDS, type StorageDriver, type StorageObjectHead, type UploadTarget } from './types.ts';

export interface S3StorageOptions {
  endpoint: string;
  /** `auto` for Cloudflare R2. */
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}

const isNotFound = (err: unknown) =>
  err instanceof S3ServiceException && (err.name === 'NotFound' || err.$metadata.httpStatusCode === 404);

/** S3-compatible bucket (Cloudflare R2 in production). The browser uploads straight to it. */
export class S3StorageDriver implements StorageDriver {
  readonly driverName = 's3' as const;
  readonly client: S3Client;
  readonly #bucket: string;

  constructor(options: S3StorageOptions) {
    this.#bucket = options.bucket;
    this.client = new S3Client({
      endpoint: options.endpoint,
      region: options.region,
      forcePathStyle: true,
      // R2 rejects the CRC32 params newer SDKs add to presigned URLs by default.
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
      credentials: { accessKeyId: options.accessKeyId, secretAccessKey: options.secretAccessKey },
    });
  }

  async getUploadTarget(params: {
    key: string;
    contentType: string;
    maxBytes: number;
    expiresSeconds?: number;
  }): Promise<UploadTarget> {
    const key = assertSafeStorageKey(params.key);
    const ttl = params.expiresSeconds ?? DEFAULT_URL_TTL_SECONDS;
    // A presigned PUT cannot cap the body size: call verifyUploadSize before using the object.
    const url = await getSignedUrl(
      this.client,
      new PutObjectCommand({ Bucket: this.#bucket, Key: key, ContentType: params.contentType }),
      { expiresIn: ttl, signableHeaders: new Set(['content-type']) },
    );
    return {
      url,
      method: 'PUT',
      headers: { 'Content-Type': params.contentType },
      storageKey: key,
      expiresAt: new Date(Date.now() + ttl * 1000).toISOString(),
    };
  }

  async getDownloadUrl(params: { key: string; expiresSeconds?: number; downloadFilename?: string }) {
    return getSignedUrl(
      this.client,
      new GetObjectCommand({
        Bucket: this.#bucket,
        Key: assertSafeStorageKey(params.key),
        ...(params.downloadFilename && { ResponseContentDisposition: contentDisposition(params.downloadFilename) }),
      }),
      { expiresIn: params.expiresSeconds ?? DEFAULT_URL_TTL_SECONDS },
    );
  }

  async putObject(params: { key: string; body: Buffer | Uint8Array | Readable; contentType?: string }) {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.#bucket,
        Key: assertSafeStorageKey(params.key),
        Body: params.body,
        ContentType: params.contentType,
      }),
    );
  }

  async getObjectBuffer(key: string): Promise<Buffer> {
    const chunks: Buffer[] = [];
    for await (const chunk of await this.getObjectStream(key)) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    return Buffer.concat(chunks);
  }

  async getObjectStream(key: string): Promise<Readable> {
    const safeKey = assertSafeStorageKey(key);
    const res = await this.client.send(new GetObjectCommand({ Bucket: this.#bucket, Key: safeKey }));
    if (!res.Body) throw new Error(`Empty S3 body for ${safeKey}`);
    return res.Body as Readable;
  }

  /** Only a 404 means "missing"; auth or network errors propagate instead of looking like no file. */
  async headObject(key: string): Promise<StorageObjectHead> {
    try {
      const res = await this.client.send(
        new HeadObjectCommand({ Bucket: this.#bucket, Key: assertSafeStorageKey(key) }),
      );
      return { exists: true, sizeBytes: res.ContentLength ?? 0, contentType: res.ContentType };
    } catch (err) {
      if (isNotFound(err)) return { exists: false };
      throw err;
    }
  }

  async deleteObject(key: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.#bucket, Key: assertSafeStorageKey(key) }));
  }

  async listKeys(prefix = ''): Promise<string[]> {
    const keys: string[] = [];
    let token: string | undefined;
    do {
      const res = await this.client.send(
        new ListObjectsV2Command({ Bucket: this.#bucket, Prefix: prefix || undefined, ContinuationToken: token }),
      );
      for (const obj of res.Contents ?? []) if (obj.Key) keys.push(obj.Key);
      token = res.IsTruncated ? res.NextContinuationToken : undefined;
    } while (token);
    return keys.sort();
  }
}
