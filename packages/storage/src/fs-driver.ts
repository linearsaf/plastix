import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { createReadStream, createWriteStream, type Dirent } from 'node:fs';
import { access, mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { assertSafeStorageKey } from './keys.ts';
import { DEFAULT_URL_TTL_SECONDS, type StorageDriver, type StorageObjectHead, type UploadTarget } from './types.ts';

export interface FsStorageOptions {
  rootDir: string;
  /** App origin that serves `/api/storage/upload` and `/api/storage/download`. */
  baseUrl: string;
  hmacSecret: string;
}

export interface SignedFsTokenPayload {
  op: 'put' | 'get';
  key: string;
  /** Unix seconds. */
  exp: number;
  maxBytes?: number;
  contentType?: string;
  downloadFilename?: string | undefined;
}

const sign = (encoded: string, secret: string) => createHmac('sha256', secret).update(encoded).digest('base64url');

export function signFsToken(payload: SignedFsTokenPayload, secret: string): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  return `${encoded}.${sign(encoded, secret)}`;
}

/** Verifies signature (constant time) and expiry; the route handler must still enforce maxBytes. */
export function verifyFsToken(token: string, secret: string): SignedFsTokenPayload {
  const parts = token.split('.');
  if (parts.length !== 2) throw new Error('Malformed storage token');
  const [encoded, sig] = parts as [string, string];
  const given = Buffer.from(sig, 'utf8');
  const expected = Buffer.from(sign(encoded, secret), 'utf8');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    throw new Error('Invalid storage token signature');
  }
  const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SignedFsTokenPayload;
  if (typeof payload.exp !== 'number' || Date.now() > payload.exp * 1000) {
    throw new Error('Storage token has expired');
  }
  return { ...payload, key: assertSafeStorageKey(payload.key) };
}

const isNotFound = (err: unknown) => (err as NodeJS.ErrnoException | undefined)?.code === 'ENOENT';

/** Local-disk driver for development; URLs point at the app, which streams to and from disk. */
export class FsStorageDriver implements StorageDriver {
  readonly driverName = 'fs' as const;
  readonly #root: string;
  readonly #baseUrl: string;
  readonly #secret: string;

  constructor(options: FsStorageOptions) {
    this.#root = resolve(options.rootDir);
    this.#baseUrl = options.baseUrl.replace(/\/+$/, '');
    this.#secret = options.hmacSecret;
  }

  #path(key: string): string {
    const full = resolve(this.#root, assertSafeStorageKey(key));
    if (!full.startsWith(this.#root + sep)) throw new Error(`Storage key escapes the root: ${key}`);
    return full;
  }

  #token(payload: Omit<SignedFsTokenPayload, 'exp'>, ttl: number) {
    const exp = Math.floor(Date.now() / 1000) + ttl;
    return { exp, token: encodeURIComponent(signFsToken({ ...payload, exp }, this.#secret)) };
  }

  async getUploadTarget(params: {
    key: string;
    contentType: string;
    maxBytes: number;
    expiresSeconds?: number;
  }): Promise<UploadTarget> {
    const key = assertSafeStorageKey(params.key);
    const { exp, token } = this.#token(
      { op: 'put', key, maxBytes: params.maxBytes, contentType: params.contentType },
      params.expiresSeconds ?? DEFAULT_URL_TTL_SECONDS,
    );
    return {
      url: `${this.#baseUrl}/api/storage/upload?token=${token}`,
      method: 'PUT',
      headers: { 'Content-Type': params.contentType },
      storageKey: key,
      expiresAt: new Date(exp * 1000).toISOString(),
    };
  }

  async getDownloadUrl(params: { key: string; expiresSeconds?: number; downloadFilename?: string }) {
    const { token } = this.#token(
      { op: 'get', key: assertSafeStorageKey(params.key), downloadFilename: params.downloadFilename },
      params.expiresSeconds ?? DEFAULT_URL_TTL_SECONDS,
    );
    return `${this.#baseUrl}/api/storage/download?token=${token}`;
  }

  /** Writes to a temp file and renames, so a reader never sees a half-written object. */
  async putObject(params: { key: string; body: Buffer | Uint8Array | Readable }): Promise<void> {
    const dest = this.#path(params.key);
    await mkdir(dirname(dest), { recursive: true });
    const tmp = `${dest}.tmp-${randomBytes(6).toString('hex')}`;
    try {
      if (params.body instanceof Readable) await pipeline(params.body, createWriteStream(tmp));
      else await writeFile(tmp, params.body);
      await rename(tmp, dest);
    } catch (err) {
      await rm(tmp, { force: true });
      throw err;
    }
  }

  async getObjectBuffer(key: string): Promise<Buffer> {
    return readFile(this.#path(key));
  }

  async getObjectStream(key: string): Promise<Readable> {
    const path = this.#path(key);
    await access(path);
    return createReadStream(path);
  }

  async headObject(key: string): Promise<StorageObjectHead> {
    try {
      const info = await stat(this.#path(key));
      return info.isFile() ? { exists: true, sizeBytes: info.size } : { exists: false };
    } catch (err) {
      if (isNotFound(err)) return { exists: false };
      throw err;
    }
  }

  async deleteObject(key: string): Promise<void> {
    await rm(this.#path(key), { force: true });
  }

  async listKeys(prefix = ''): Promise<string[]> {
    const start = prefix ? this.#path(prefix.replace(/\/+$/, '')) : this.#root;
    const keys: string[] = [];
    const walk = async (dir: string): Promise<void> => {
      let entries: Dirent[];
      try {
        entries = await readdir(dir, { withFileTypes: true });
      } catch (err) {
        if (isNotFound(err)) return;
        throw err;
      }
      for (const entry of entries) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) await walk(full);
        else if (entry.isFile() && !entry.name.includes('.tmp-')) {
          keys.push(relative(this.#root, full).split(sep).join('/'));
        }
      }
    };
    await walk(start);
    return keys.sort();
  }
}
