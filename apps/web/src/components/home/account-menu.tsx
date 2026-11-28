'use client';

import { ChevronDown, LogOut } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';
import { focusRing } from '@/components/ui/tone.ts';
import { Link } from '@/i18n/navigation.ts';
import { isStaffRole } from '@/lib/auth/roles-client.ts';
import { signOutAndGoHome } from '@/lib/auth/sign-out.ts';
import type { Account } from '@/lib/auth/use-account.ts';
import { cx } from '@/lib/cx.ts';

const row =
  'sq-control flex h-10 w-full cursor-pointer items-center gap-2.5 px-3 text-left text-[14.5px] text-ink transition-[background-color] duration-(--duration-fast) ease-out hover:bg-paper focus-visible:outline-glacier-deep';

/**
 * Disclosure for a signed-in person: their name opens Akun, Admin (staff only; the server still
 * guards it) and Keluar. Esc or a press outside closes it and returns focus to the button.
 */
export function AccountMenu({ account, className }: { account: Account; className?: string }) {
  const t = useTranslations('home.header');
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLElement>(null);
  const firstName = account.name.trim().split(/\s+/)[0] || account.email;

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (panel.current?.contains(target) || button.current?.contains(target)) return;
      setOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [open]);

  return (
    <div className={cx('relative', className)}>
      <button
        ref={button}
        type="button"
        aria-label={t('accountMenuFor', { name: account.name })}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((v) => !v)}
        className={cx(
          'inline-flex h-10 max-w-[12rem] cursor-pointer items-center gap-1.5 text-[14.5px] font-medium text-ink transition-colors hover:text-ink-soft',
          focusRing.paper,
        )}
      >
        <span className="truncate">{firstName}</span>
        <ChevronDown
          aria-hidden="true"
          className={cx(
            'size-4 shrink-0 text-ink-soft transition-[rotate] duration-(--duration-fast)',
            open && 'rotate-180',
          )}
          strokeWidth={1.75}
        />
      </button>
      {open && (
        <nav
          ref={panel}
          id={panelId}
          data-squircle={14}
          aria-label={t('accountMenu')}
          className="sq-tile absolute top-full right-0 z-50 mt-2 w-56 border border-line-strong bg-raised p-1 shadow-pop"
        >
          <p className="truncate border-line border-b px-3 pt-2 pb-2.5 font-mono text-[12px] text-ink-soft">
            {account.email}
          </p>
          <div className="py-1">
            <Link href="/akun" data-squircle={12} className={row} onClick={() => setOpen(false)}>
              {t('account')}
            </Link>
            {isStaffRole(account.role) && (
              <Link href="/admin" data-squircle={12} className={row} onClick={() => setOpen(false)}>
                {t('admin')}
              </Link>
            )}
          </div>
          <div className="border-line border-t pt-1">
            <button
              type="button"
              data-squircle={12}
              className={row}
              onClick={() => void signOutAndGoHome(locale)}
            >
              <LogOut aria-hidden="true" className="size-4 text-ink-soft" strokeWidth={1.75} />
              {t('signOut')}
            </button>
          </div>
        </nav>
      )}
    </div>
  );
}
