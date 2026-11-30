import { ChevronDown } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Reveal } from '@/components/ui/reveal.tsx';
import { Link } from '@/i18n/navigation.ts';

interface FaqItem {
  q: string;
  a: string;
}

/** Short FAQ with only written facts; anything about tolerances or refunds points to /kebijakan. */
export function HomeFaq() {
  const t = useTranslations('home.faq');
  const items = t.raw('items') as FaqItem[];

  return (
    <section aria-labelledby="home-faq-title" className="min-w-0 py-10 lg:py-14">
      <Reveal>
        <h2 id="home-faq-title" className="text-[22px] leading-tight font-semibold text-slate sm:text-[26px]">
          {t('title')}
        </h2>
        <div className="mt-4 flex flex-col gap-2">
          {items.map((item) => (
            <details key={item.q} data-squircle={14} className="sq-tile group border border-line bg-raised">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-4 py-2.5 text-[15px] font-semibold text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink [&::-webkit-details-marker]:hidden">
                {item.q}
                <ChevronDown
                  aria-hidden="true"
                  className="size-4 shrink-0 text-ink-soft transition-transform duration-(--duration-fast) group-open:rotate-180 motion-reduce:transition-none"
                />
              </summary>
              <p className="px-4 pb-3.5 text-[14.5px] leading-relaxed text-ink-soft">{item.a}</p>
            </details>
          ))}
        </div>
        <p className="mt-4">
          <Link
            href="/kebijakan"
            className="inline-flex min-h-11 items-center font-semibold text-[14.5px] text-ink underline decoration-line-strong decoration-2 underline-offset-4 hover:decoration-ink"
          >
            {t('policyLink')}
          </Link>
        </p>
      </Reveal>
    </section>
  );
}
