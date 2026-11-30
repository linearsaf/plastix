'use client';

import { useEffect } from 'react';

const KEY = 'taktils.visit';

/**
 * Counts a visit once per browser session for the funnel (M9-Q7). Staff pages are skipped so
 * Saf's own admin work does not inflate the numbers.
 */
export function VisitBeacon() {
  useEffect(() => {
    try {
      if (sessionStorage.getItem(KEY) || /(^|\/)admin(\/|$)/.test(location.pathname)) return;
      const sid = crypto.randomUUID();
      sessionStorage.setItem(KEY, sid);
      navigator.sendBeacon('/api/events/visit', new Blob([JSON.stringify({ sid })], { type: 'text/plain' }));
    } catch {
      // Storage disabled or beacon unavailable: the visit simply goes uncounted.
    }
  }, []);
  return null;
}
