/** Full page load, so server components read the new session cookie. Kept separate to stub in tests. */
export function hardNavigate(url: string): void {
  window.location.assign(url);
}
