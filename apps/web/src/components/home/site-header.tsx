'use client';

import { Menu, Search, ShoppingBag, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';
import { SearchField } from '@/components/ui/search-field.tsx';
import { Link } from '@/i18n/navigation.ts';
import { useAccount } from '@/lib/auth/use-account.ts';
import { useCartCount } from '@/lib/cart/cart-store.ts';
import { cx } from '@/lib/cx.ts';
import { AccountMenu } from './account-menu.tsx';
import { CommandDialog } from './command-dialog.tsx';
import { LocaleSwitch } from './locale-switch.tsx';

/** What the listener below answers to; announced on every control that opens the dialog. */
const KEY_SHORTCUTS = 'Control+K Meta+K';

/** Text link look; the display class (`inline-flex` or `hidden lg:inline-flex`) is added per link. */
const navLink =
  'h-[38px] items-center text-[14.5px] font-medium whitespace-nowrap text-ink-soft underline decoration-transparent decoration-2 underline-offset-[6px] transition-colors duration-(--duration-fast) ease-out hover:text-ink hover:decoration-glacier-deep';

/** The links the menu holds below `lg`, where the bar has no room for them. */
const MENU_LINKS = [
  { href: '/library', key: 'library' },
  { href: '/lacak', key: 'track' },
] as const;

/** macOS and iOS (⌘ instead of Ctrl): User-Agent Client Hints first, the older fields as a fallback. */
export function isApplePlatform(): boolean {
  const hints = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData;
  const platform = hints?.platform || navigator.platform || navigator.userAgent;
  return /mac|iphone|ipad|ipod/i.test(platform);
}

/** Sticky, blurred topbar: wordmark, Ctrl K search, Library, order tracking, sign-in and cart. */
export function SiteHeader() {
  const t = useTranslations('home.header');
  const account = useAccount();
  const cartCount = useCartCount();
  const [searchOpen, setSearchOpen] = useState(false);
  const [shortcut, setShortcut] = useState('Ctrl K');
  const openSearch = () => setSearchOpen(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuId = useId();
  const menuButton = useRef<HTMLButtonElement>(null);
  const menuPanel = useRef<HTMLElement>(null);

  // Ctrl K / Cmd K toggles the palette from anywhere on the page.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setSearchOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // The menu below lg: focus lands on its first link; Esc closes it and returns to the button; a press
  // outside it (or on a link, via onClick) closes it; so does widening to lg, where the bar shows the links.
  useEffect(() => {
    if (!menuOpen) return;
    menuPanel.current?.querySelector('a')?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setMenuOpen(false);
      menuButton.current?.focus();
    };
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (menuPanel.current?.contains(target) || menuButton.current?.contains(target)) return;
      setMenuOpen(false);
    };
    const wide = window.matchMedia?.('(min-width: 1024px)');
    const onWide = () => wide?.matches && setMenuOpen(false);
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    wide?.addEventListener('change', onWide);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
      wide?.removeEventListener('change', onWide);
    };
  }, [menuOpen]);

  // The key cap follows the platform; decided after hydration so server and client markup agree.
  useEffect(() => {
    if (isApplePlatform()) setShortcut('⌘K');
  }, []);

  return (
    <header className="sticky top-0 z-40 border-line border-b bg-paper/85 backdrop-blur-md">
      <div className="mx-auto flex h-[64px] max-w-[1440px] items-center gap-3 px-4 sm:px-10 md:gap-6">
        <Link
          href="/"
          aria-label={t('homeLink')}
          className="group flex h-[38px] shrink-0 items-center gap-2.5"
        >
          {/* biome-ignore lint/performance/noImgElement: static brand SVG, no optimisation needed */}
          <img
            src="/brand/taktils-logo.svg"
            alt=""
            width={128}
            height={28}
            className="h-7 w-auto transition-opacity duration-(--duration-fast) group-hover:opacity-85"
          />
        </Link>

        <div className="hidden min-w-0 max-w-[380px] flex-1 md:block">
          <SearchField
            placeholder={t('search')}
            onOpen={openSearch}
            shortcut={shortcut}
            keyShortcuts={KEY_SHORTCUTS}
          />
        </div>

        <div className="ml-auto flex items-center gap-2 sm:gap-3 lg:gap-6">
          <button
            type="button"
            data-squircle={12}
            onClick={openSearch}
            aria-label={t('search')}
            aria-haspopup="dialog"
            aria-keyshortcuts={KEY_SHORTCUTS}
            className="sq-control grid size-[38px] cursor-pointer place-items-center border border-line bg-raised text-ink transition-colors duration-(--duration-fast) ease-out hover:border-glacier-deep focus-visible:outline-ink md:hidden"
          >
            <Search aria-hidden="true" className="size-4" strokeWidth={1.75} />
          </button>
          <button
            ref={menuButton}
            type="button"
            data-squircle={12}
            onClick={() => setMenuOpen((open) => !open)}
            aria-label={t('menu')}
            aria-expanded={menuOpen}
            aria-controls={menuOpen ? menuId : undefined}
            className="sq-control grid size-[38px] cursor-pointer place-items-center border border-line bg-raised text-ink transition-colors duration-(--duration-fast) ease-out hover:border-glacier-deep focus-visible:outline-ink lg:hidden"
          >
            {menuOpen ? (
              <X aria-hidden="true" className="size-4" strokeWidth={1.75} />
            ) : (
              <Menu aria-hidden="true" className="size-4" strokeWidth={1.75} />
            )}
          </button>
          <nav aria-label={t('nav')} className="flex items-center gap-3 sm:gap-4 lg:gap-6">
            <Link href="/library" className={`hidden lg:inline-flex ${navLink}`}>
              {t('library')}
            </Link>
            <Link href="/lacak" className={`hidden lg:inline-flex ${navLink}`}>
              {t('track')}
            </Link>
            {account ? (
              <AccountMenu account={account} className="hidden sm:block" />
            ) : (
              <Link href="/masuk" className={`hidden sm:inline-flex ${navLink}`}>
                {t('signIn')}
              </Link>
            )}
            {/* Below sm the language switch lives in the menu, so the bar keeps its gutter. */}
            <div className="hidden sm:block">
              <LocaleSwitch className="-mx-1.5" />
            </div>
            <Link
              href="/keranjang"
              data-squircle={12}
              className="sq-control gloss inline-flex h-[38px] items-center gap-2 bg-slate pr-2 pl-3 text-[14.5px] font-semibold leading-none text-raised transition-[translate,box-shadow] duration-(--duration-fast) ease-out hover:-translate-y-px hover:shadow-pop active:translate-y-0 sm:pl-3.5"
            >
              <ShoppingBag aria-hidden="true" className="size-4 sm:hidden" strokeWidth={1.75} />
              <span className="sr-only sm:not-sr-only">{t('cart')}</span>
              <span
                aria-hidden="true"
                data-squircle={8}
                className={cx(
                  'sq-badge grid h-6 min-w-6 place-items-center px-1.5 font-mono text-[12.5px] text-raised tabular transition-colors',
                  cartCount > 0 ? 'bg-racing' : 'bg-ink-soft',
                )}
              >
                {cartCount}
              </span>
              <span className="sr-only">{t('cartCount', { count: cartCount })}</span>
            </Link>
          </nav>
        </div>
      </div>
      {menuOpen && (
        <nav
          ref={menuPanel}
          id={menuId}
          aria-label={t('menuNav')}
          className="border-line border-t bg-paper lg:hidden"
        >
          <ul className="mx-auto flex max-w-[1440px] flex-col px-4 sm:px-10">
            {[
              ...MENU_LINKS,
              account
                ? ({ href: '/akun', key: 'account' } as const)
                : ({ href: '/masuk', key: 'signIn' } as const),
            ].map(({ href, key }) => (
              <li key={key} className="border-line border-t first:border-t-0">
                <Link
                  href={href}
                  onClick={() => setMenuOpen(false)}
                  className="flex h-12 items-center text-[16px] font-medium text-ink hover:text-glacier-deep focus-visible:outline-ink"
                >
                  {t(key)}
                </Link>
              </li>
            ))}
            <li className="border-line border-t py-1 sm:hidden">
              <LocaleSwitch />
            </li>
          </ul>
        </nav>
      )}
      <CommandDialog open={searchOpen} onOpenChange={setSearchOpen} account={account} />
    </header>
  );
}
