import { ArrowRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Reveal } from '@/components/ui/reveal.tsx';
import { Link } from '@/i18n/navigation.ts';

interface Step {
  title: string;
  body: string;
}

/** The four written steps of the order flow (PRD section 4), as an ordered list. */
export function HowItWorks() {
  const t = useTranslations('home.howItWorks');
  const steps = t.raw('steps') as Step[];

  return (
    <section
      aria-labelledby="how-it-works-title"
      className="mx-auto w-full max-w-7xl px-4 py-10 sm:px-6 lg:py-14"
    >
      <Reveal>
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <h2
            id="how-it-works-title"
            className="text-[22px] leading-tight font-semibold text-slate sm:text-[26px]"
          >
            {t('title')}
          </h2>
          <Link
            href="/cara-kerja"
            className="inline-flex min-h-11 items-center gap-1.5 text-[14.5px] font-semibold text-ink underline decoration-line-strong decoration-2 underline-offset-4 hover:decoration-ink"
          >
            {t('more')}
            <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        </div>
        <ol className="mt-4 grid gap-3 sm:mt-6 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4">
          {steps.map((step, index) => (
            <li
              key={step.title}
              data-squircle={14}
              className="sq-tile flex flex-col gap-2 border border-line bg-raised p-4"
            >
              <span aria-hidden="true" className="font-mono text-[13px] font-semibold text-ink-soft">
                {String(index + 1).padStart(2, '0')}
              </span>
              <h3 className="text-[16px] leading-snug font-semibold text-ink">{step.title}</h3>
              <p className="text-[14.5px] leading-relaxed text-ink-soft">{step.body}</p>
            </li>
          ))}
        </ol>
      </Reveal>
    </section>
  );
}
