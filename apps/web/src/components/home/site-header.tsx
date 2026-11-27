'use client';

import { Search, ShoppingBag } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { SearchField } from '@/components/ui/search-field.tsx';
import { Link } from '@/i18n/navigation.ts';
import { CommandDialog } from './command-dialog.tsx';
import { LocaleSwitch } from './locale-switch.tsx';

/** What the listener below answers to; announced on every control that opens the dialog. */
const KEY_SHORTCUTS = 'Control+K Meta+K';

/** Text link look; the display class (`inline-flex` or `hidden lg:inline-flex`) is added per link. */
const navLink =
  'h-10 items-center text-[14.5px] font-medium whitespace-nowrap underline decoration-transparent decoration-2 underline-offset-[5px] transition-[text-decoration-color] duration-(--duration-fast) ease-out hover:decoration-cobalt';

/** Sticky, blurred topbar: wordmark, Ctrl K search, Library, order tracking, sign-in and cart. */
export function SiteHeader() {
  const t = useTranslations('home.header');
  const cartCount = 0;
  const [searchOpen, setSearchOpen] = useState(false);
  const [shortcut, setShortcut] = useState('Ctrl K');
  const openSearch = () => setSearchOpen(true);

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

  // The key cap follows the platform; decided after hydration so server and client markup agree.
  useEffect(() => {
    if (/Mac|iPhone|iPad/.test(navigator.platform)) setShortcut('⌘ K');
  }, []);

  return (
    <header className="sticky top-0 z-40 border-line border-b bg-paper/80 backdrop-blur-md">
      <div className="mx-auto flex h-[60px] max-w-[1440px] items-center gap-3 px-4 sm:px-10 md:gap-6">
        <Link href="/" aria-label={t('homeLink')} className="flex shrink-0 items-center gap-2.5">
          <span
            aria-hidden="true"
            className="gloss grid size-[30px] place-items-center rounded-tile bg-chartreuse font-display text-[16px] font-black leading-none font-stretch-[125%]"
          >
            P
          </span>
          <span className="display text-[22px] leading-none font-stretch-[122%]">Plastix</span>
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
            onClick={openSearch}
            aria-label={t('search')}
            aria-haspopup="dialog"
            aria-keyshortcuts={KEY_SHORTCUTS}
            className="grid size-10 cursor-pointer place-items-center border border-line bg-raised text-forest transition-[border-color] duration-(--duration-fast) ease-out hover:border-line-strong focus-visible:outline-cobalt md:hidden"
          >
            <Search aria-hidden="true" className="size-4" strokeWidth={1.75} />
          </button>
          <nav aria-label={t('nav')} className="flex items-center gap-3 sm:gap-4 lg:gap-6">
            <Link href="/library" className={`hidden lg:inline-flex ${navLink}`}>
              {t('library')}
            </Link>
            <Link href="/lacak" className={`hidden lg:inline-flex ${navLink}`}>
              {t('track')}
            </Link>
            <Link href="/masuk" className={`hidden sm:inline-flex ${navLink}`}>
              {t('signIn')}
            </Link>
            <LocaleSwitch className="-mx-1.5" />
            <Link
              href="/keranjang"
              className="gloss inline-flex h-10 items-center gap-2 bg-forest pr-2 pl-3 text-[14.5px] font-semibold leading-none text-paper transition-[translate,box-shadow] duration-(--duration-fast) ease-out hover:-translate-y-px hover:shadow-pop active:translate-y-0 sm:pl-3.5"
            >
              <ShoppingBag aria-hidden="true" className="size-4 sm:hidden" strokeWidth={1.75} />
              <span className="sr-only sm:not-sr-only">{t('cart')}</span>
              <span
                aria-hidden="true"
                className="grid h-6 min-w-6 place-items-center bg-chartreuse px-1.5 font-mono text-[13px] text-forest"
              >
                {cartCount}
              </span>
              <span className="sr-only">{t('cartCount', { count: cartCount })}</span>
            </Link>
          </nav>
        </div>
      </div>
      <CommandDialog open={searchOpen} onOpenChange={setSearchOpen} />
    </header>
  );
}
