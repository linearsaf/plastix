/**
 * `attachment` header for a user-supplied filename: a quoted ASCII fallback with quotes, control
 * characters and non-ASCII replaced by `_`, plus the exact name as RFC 5987 `filename*`.
 */
export function contentDisposition(filename: string): string {
  const ascii = filename.replace(/[^\x20-\x7e]|["\\]/g, '_');
  const encoded = encodeURIComponent(filename).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}
