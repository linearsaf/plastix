import { useTranslations } from 'next-intl';

/**
 * Studio tag in a bordered pill with a Racing Red dot, the two-line headline (its second line in
 * the Racing Red accent), and the one-line promise under it.
 */
export function Hero() {
  const t = useTranslations('home.hero');

  return (
    <div className="flex flex-col items-start gap-4 lg:gap-5">
      <p
        data-squircle={8}
        className="sq-badge inline-flex items-center gap-2 border border-line bg-raised px-3 py-1.5 font-mono text-[11.5px] leading-4 font-medium tracking-[0.06em] text-slate uppercase"
      >
        <span aria-hidden="true" className="size-1.5 rounded-full bg-racing" />
        {t('eyebrow')}
      </p>
      <h1 className="display text-[52px] leading-[0.95] text-slate sm:text-[64px] lg:text-[64px] xl:text-[76px]">
        {t.rich('title', {
          br: () => <br />,
          hl: (chunks) => <span className="text-racing">{chunks}</span>,
        })}
      </h1>
      <p className="max-w-[46ch] text-[15.5px] leading-[1.58] text-ink-soft sm:text-[16.5px]">{t('lede')}</p>
    </div>
  );
}
