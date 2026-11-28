import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button.tsx';

export type PlaceholderKey = 'upload' | 'library' | 'track' | 'cart' | 'policies' | 'how';

/**
 * Honest stand-in for a page whose milestone has not landed yet (upload M6, library M7, cart and
 * tracking M8, policies M10): a title, one sentence, and the way home. No dead links in the shell.
 */
export function PlaceholderPage({ page }: { page: PlaceholderKey }) {
  const t = useTranslations('placeholder');
  return (
    <main
      id="main"
      className="mx-auto flex w-full max-w-[40rem] flex-col items-start gap-5 px-5 pt-14 pb-24 sm:pt-20"
    >
      <h1 className="text-[clamp(30px,5vw,44px)] leading-[1.05] font-extrabold font-stretch-[112%] tracking-[-0.02em] text-balance text-forest">
        {t(`${page}.title`)}
      </h1>
      <p className="text-base text-pretty text-ink-soft">{t(`${page}.body`)}</p>
      <Button variant="secondary" href="/">
        {t('back')}
      </Button>
    </main>
  );
}
