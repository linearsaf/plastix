'use client';

import { LogOut } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { signOutAndGoHome } from '@/lib/auth/sign-out.ts';

export function SignOutButton({ className }: { className?: string }) {
  const t = useTranslations('account');
  const locale = useLocale();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant="ghost"
      type="button"
      loading={busy}
      {...(className && { className })}
      onClick={async () => {
        setBusy(true);
        await signOutAndGoHome(locale);
      }}
    >
      <LogOut aria-hidden="true" strokeWidth={1.75} />
      {t('signOut')}
    </Button>
  );
}
