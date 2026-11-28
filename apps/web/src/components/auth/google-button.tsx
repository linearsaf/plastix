'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { getPathname } from '@/i18n/navigation.ts';
import { authClient } from '@/lib/auth/client.ts';

/** Monochrome Google "G" in the button's ink (DESIGN.md keeps hex colours out of components). */
function GoogleMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor">
      <path d="M21.6 12.23c0-.7-.06-1.37-.18-2.02H12v3.83h5.38a4.6 4.6 0 0 1-2 3.02v2.5h3.23c1.9-1.74 2.99-4.31 2.99-7.33ZM12 22c2.7 0 4.96-.9 6.61-2.43l-3.23-2.5c-.9.6-2.04.95-3.38.95-2.6 0-4.8-1.75-5.59-4.11H3.08v2.58A10 10 0 0 0 12 22Zm-5.59-8.09a6 6 0 0 1 0-3.82V7.51H3.08a10 10 0 0 0 0 8.98l3.33-2.58ZM12 5.98c1.47 0 2.79.5 3.83 1.5l2.86-2.87A9.6 9.6 0 0 0 12 2a10 10 0 0 0-8.92 5.51l3.33 2.58C7.2 7.73 9.4 5.98 12 5.98Z" />
    </svg>
  );
}

/** "Continue with Google": back to `next` on success, to sign in with an error flag on failure. */
export function GoogleButton({ next }: { next: string }) {
  const t = useTranslations('auth.common');
  const locale = useLocale();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant="secondary"
      size="lg"
      type="button"
      loading={busy}
      className="w-full"
      onClick={async () => {
        setBusy(true);
        await authClient.signIn.social({
          provider: 'google',
          callbackURL: next,
          errorCallbackURL: getPathname({ locale, href: { pathname: '/masuk', query: { error: 'google' } } }),
        });
      }}
    >
      <GoogleMark />
      {t('google')}
    </Button>
  );
}

export function OrDivider() {
  const t = useTranslations('auth.common');
  return (
    <div className="flex items-center gap-3 text-[13px] text-ink-soft" aria-hidden="true">
      <span className="h-px flex-1 bg-line" />
      {t('or')}
      <span className="h-px flex-1 bg-line" />
    </div>
  );
}
