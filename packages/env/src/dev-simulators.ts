const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * Whether the Duitku and RajaOngkir simulators may stand in for missing credentials.
 *
 * Always outside production. A production build (`next start`) refuses them, so taktils.com never
 * takes fake payments, unless `ALLOW_DEV_SIMULATORS=1` is set and `APP_URL` is a loopback host:
 * the CI E2E job serves the production build on localhost without third-party keys.
 */
export function devSimulatorsAllowed(env: Record<string, string | undefined>): boolean {
  if (env.NODE_ENV !== 'production') return true;
  if (env.ALLOW_DEV_SIMULATORS !== '1' || !env.APP_URL) return false;
  try {
    return LOOPBACK_HOSTS.has(new URL(env.APP_URL).hostname);
  } catch {
    return false;
  }
}
