import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { S3ServiceException } from '@aws-sdk/client-s3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { contentDisposition } from './content-disposition.ts';
import { createStorage } from './create.ts';
import { FsStorageDriver, signFsToken, verifyFsToken } from './fs-driver.ts';
import { assertSafeStorageKey, buildPreviewKey, buildSliceOutputKey, buildUploadKey } from './keys.ts';
import { S3StorageDriver } from './s3-driver.ts';
import { verifyUploadSize } from './verify.ts';

const SECRET = 'f4c2a9e7b1d36058a2c4e6f8b0d1a3c5';
const R2 = {
  endpoint: 'https://abc12345def.r2.cloudflarestorage.com',
  region: 'auto',
  bucket: 'plastix-prod',
  accessKeyId: 'b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6',
  secretAccessKey: '9d1e7f3a2c6b8e0f4a5d7c9b1e3f5a7c9d1e3f5a7b9c1d3e5f7a9b1c3d5e7f9a',
};

describe('storage keys', () => {
  it('rejects traversal, absolute and NUL keys', () => {
    for (const bad of ['../etc/passwd', '/abs/x.stl', 'uploads/../../secret', 'a\0b', '', 'uploads\\..\\x']) {
      expect(() => assertSafeStorageKey(bad)).toThrow();
    }
    expect(assertSafeStorageKey('uploads/2026/11/part.stl')).toBe('uploads/2026/11/part.stl');
  });

  it('builds keys by kind with a two-character fan-out for content-addressed files', () => {
    expect(buildUploadKey('0193a', '.STL', new Date('2026-11-27T00:00:00Z'))).toBe('uploads/2026/11/0193a.stl');
    expect(buildPreviewKey('ab12ff', 2)).toBe('previews/ab/ab12ff_p2.glb');
    expect(buildSliceOutputKey('cd34ee')).toBe('slices/cd/cd34ee.gcode.3mf');
  });
});

describe('fs tokens', () => {
  const exp = () => Math.floor(Date.now() / 1000) + 60;

  it('round-trips a signed token', () => {
    const token = signFsToken({ op: 'put', key: 'uploads/a.stl', exp: exp(), maxBytes: 1024 }, SECRET);
    expect(verifyFsToken(token, SECRET)).toMatchObject({ op: 'put', key: 'uploads/a.stl', maxBytes: 1024 });
  });

  it('rejects tampering, a wrong secret, expiry and malformed tokens', () => {
    const token = signFsToken({ op: 'get', key: 'uploads/a.stl', exp: exp() }, SECRET);
    expect(() => verifyFsToken(`${token}x`, SECRET)).toThrow(/signature/);
    expect(() => verifyFsToken(token, `${SECRET}x`)).toThrow(/signature/);
    const expired = signFsToken({ op: 'get', key: 'uploads/a.stl', exp: exp() - 120 }, SECRET);
    expect(() => verifyFsToken(expired, SECRET)).toThrow(/expired/);
    expect(() => verifyFsToken('nodot', SECRET)).toThrow(/Malformed/);
  });
});

describe('FsStorageDriver', () => {
  let root: string;
  let driver: FsStorageDriver;
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'plastix-fs-'));
    driver = new FsStorageDriver({ rootDir: root, baseUrl: 'http://localhost:3000/', hmacSecret: SECRET });
  });
  afterEach(async () => rm(root, { recursive: true, force: true }));

  it('puts, heads, reads, lists and deletes', async () => {
    const key = 'uploads/2026/11/model.stl';
    const body = Buffer.from('solid t\nendsolid t\n');
    await driver.putObject({ key, body });
    expect(await driver.headObject(key)).toEqual({ exists: true, sizeBytes: body.length });
    expect((await driver.getObjectBuffer(key)).equals(body)).toBe(true);
    expect(await driver.listKeys('uploads')).toEqual([key]);
    await driver.deleteObject(key);
    expect(await driver.headObject(key)).toEqual({ exists: false });
  });

  it('issues signed upload and download URLs on the app origin', async () => {
    const target = await driver.getUploadTarget({ key: 'uploads/n.stl', contentType: 'model/stl', maxBytes: 10 });
    expect(target.url).toMatch(/^http:\/\/localhost:3000\/api\/storage\/upload\?token=/);
    const token = new URL(target.url).searchParams.get('token') ?? '';
    expect(verifyFsToken(token, SECRET)).toMatchObject({ op: 'put', maxBytes: 10, contentType: 'model/stl' });
    expect(await driver.getDownloadUrl({ key: 'uploads/n.stl' })).toContain('/api/storage/download?token=');
  });
});

describe('S3StorageDriver (Cloudflare R2)', () => {
  it('presigns PUT with the content type and without CRC32 checksum params', async () => {
    const s3 = new S3StorageDriver(R2);
    const target = await s3.getUploadTarget({
      key: 'uploads/2026/11/part.stl',
      contentType: 'model/stl',
      maxBytes: 1024,
      expiresSeconds: 600,
    });
    expect(target.url).toContain('abc12345def.r2.cloudflarestorage.com/plastix-prod/uploads/2026/11/part.stl');
    expect(target.url).toContain('X-Amz-SignedHeaders=content-type%3Bhost');
    expect(target.url).not.toContain('x-amz-checksum-crc32');
    expect(target.url).not.toContain('x-amz-sdk-checksum-algorithm');
    expect(target.headers['Content-Type']).toBe('model/stl');
  });

  it('presigns GET with a safe attachment filename', async () => {
    const url = await new S3StorageDriver(R2).getDownloadUrl({
      key: 'slices/aa/x.gcode.3mf',
      downloadFilename: 'bracket "v2".gcode.3mf',
    });
    const disposition = new URL(url).searchParams.get('response-content-disposition');
    expect(disposition).toBe(contentDisposition('bracket "v2".gcode.3mf'));
  });

  it('reports a missing object as not existing but rethrows other errors', async () => {
    const s3 = new S3StorageDriver(R2);
    const send = vi.spyOn(s3.client, 'send');
    send.mockRejectedValueOnce(
      new S3ServiceException({ name: 'NotFound', $fault: 'client', $metadata: { httpStatusCode: 404 } }),
    );
    expect(await s3.headObject('uploads/missing.stl')).toEqual({ exists: false });
    send.mockRejectedValueOnce(
      new S3ServiceException({ name: 'AccessDenied', $fault: 'client', $metadata: { httpStatusCode: 403 } }),
    );
    await expect(s3.headObject('uploads/x.stl')).rejects.toThrow();
  });
});

describe('contentDisposition', () => {
  it('quotes an ASCII fallback and adds an RFC 5987 UTF-8 name', () => {
    expect(contentDisposition('vas "bunga"\r\n.stl')).toBe(
      `attachment; filename="vas _bunga___.stl"; filename*=UTF-8''vas%20%22bunga%22%0D%0A.stl`,
    );
    expect(contentDisposition('vas–bunga.stl')).toContain(`filename="vas_bunga.stl"`);
  });
});

describe('verifyUploadSize', () => {
  let root: string;
  let driver: FsStorageDriver;
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'plastix-verify-'));
    driver = new FsStorageDriver({ rootDir: root, baseUrl: 'http://localhost:3000', hmacSecret: SECRET });
  });
  afterEach(async () => rm(root, { recursive: true, force: true }));

  it('accepts an object within the limit', async () => {
    await driver.putObject({ key: 'uploads/ok.stl', body: Buffer.alloc(100) });
    expect(await verifyUploadSize(driver, 'uploads/ok.stl', 100)).toEqual({ ok: true, sizeBytes: 100 });
  });

  it('reports a missing upload', async () => {
    expect(await verifyUploadSize(driver, 'uploads/none.stl', 100)).toEqual({ ok: false, reason: 'missing' });
  });

  it('deletes an oversized or empty upload, since a presigned PUT cannot cap the size', async () => {
    await driver.putObject({ key: 'uploads/big.stl', body: Buffer.alloc(101) });
    expect(await verifyUploadSize(driver, 'uploads/big.stl', 100)).toEqual({
      ok: false,
      reason: 'too_large',
      sizeBytes: 101,
    });
    expect((await driver.headObject('uploads/big.stl')).exists).toBe(false);

    await driver.putObject({ key: 'uploads/empty.stl', body: Buffer.alloc(0) });
    expect(await verifyUploadSize(driver, 'uploads/empty.stl', 100)).toEqual({
      ok: false,
      reason: 'empty',
      sizeBytes: 0,
    });
    expect((await driver.headObject('uploads/empty.stl')).exists).toBe(false);
  });
});

describe('createStorage', () => {
  it('builds the driver named by the env, with no fallback', () => {
    const fsDriver = createStorage(
      { STORAGE_DRIVER: 'fs', STORAGE_FS_ROOT: tmpdir(), STORAGE_HMAC_SECRET: SECRET },
      { appUrl: 'http://localhost:3000' },
    );
    expect(fsDriver.driverName).toBe('fs');
    const s3Driver = createStorage(
      {
        STORAGE_DRIVER: 's3',
        S3_ENDPOINT: R2.endpoint,
        S3_REGION: 'auto',
        S3_BUCKET: R2.bucket,
        S3_ACCESS_KEY_ID: R2.accessKeyId,
        S3_SECRET_ACCESS_KEY: R2.secretAccessKey,
      },
      { appUrl: 'http://localhost:3000' },
    );
    expect(s3Driver.driverName).toBe('s3');
  });
});
