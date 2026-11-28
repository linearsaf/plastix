const PROBE = 'http://plastix.invalid';

/**
 * Where to go after signing in: only a path on this site (no other origin, no `//host`,
 * no backslash tricks, no auth API). Anything else falls back.
 */
export function safeNext(raw: string | null | undefined, fallback = '/'): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) return fallback;
  let decoded: string;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    return fallback;
  }
  if (decoded.startsWith('//') || decoded.includes('\\')) return fallback;
  const url = new URL(raw, PROBE);
  if (url.origin !== PROBE || url.pathname.startsWith('/api/')) return fallback;
  return `${url.pathname}${url.search}${url.hash}`;
}
