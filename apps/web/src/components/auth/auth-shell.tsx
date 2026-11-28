import type { ReactNode } from 'react';

/**
 * One narrow column: heading, one sentence, the form. The inputs and the submit sit at the top so
 * a phone keyboard never hides the button.
 */
export function AuthShell({ title, lede, children }: { title: string; lede?: string; children: ReactNode }) {
  return (
    <main id="main" className="mx-auto flex w-full max-w-[28rem] flex-col gap-8 px-5 pt-10 pb-20 sm:pt-16">
      <header className="flex flex-col gap-3">
        <h1 className="text-[clamp(30px,5vw,40px)] leading-[1.05] font-extrabold font-stretch-[112%] tracking-[-0.02em] text-balance text-forest">
          {title}
        </h1>
        {lede && <p className="text-base text-pretty text-ink-soft">{lede}</p>}
      </header>
      {children}
    </main>
  );
}
