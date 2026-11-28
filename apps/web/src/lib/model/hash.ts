/*
 * sha256 of an upload, as the server and the slicing worker compute it (lowercase hex).
 *
 * Web Crypto has no incremental digest, so the file is hashed as one buffer. That costs no extra
 * memory where it matters: the parse worker already holds the whole file to parse it, and hashes
 * that same buffer (parse-handler.ts). A hand-written incremental SHA-256 would allow 8 MB chunks
 * but runs several times slower than the native digest for a 100 MB file, for no memory gain
 * there. `crypto.subtle.digest` is asynchronous and runs off the calling thread, so calling
 * `sha256` from the page does not block it either.
 */

const HEX = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'));

export async function sha256Hex(data: ArrayBuffer | Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  let hex = '';
  for (const byte of digest) hex += HEX[byte];
  return hex;
}

export async function sha256(file: Blob): Promise<string> {
  return sha256Hex(await file.arrayBuffer());
}
