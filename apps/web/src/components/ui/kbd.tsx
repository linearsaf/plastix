import type { ComponentProps } from 'react';
import { cx } from '@/lib/cx.ts';
import type { Tone } from './tone.ts';

export interface KbdProps extends ComponentProps<'kbd'> {
  tone?: Tone;
}

/** Key cap for shortcuts ("Ctrl K", "Esc"): hairline box, Fragment Mono. */
export function Kbd({ tone = 'paper', className, children, ...rest }: KbdProps) {
  return (
    <kbd
      className={cx(
        'inline-flex h-[22px] min-w-[22px] shrink-0 items-center justify-center border px-2 font-mono text-[12px] leading-none',
        tone === 'dark' ? 'border-paper/25 text-on-dark-soft' : 'border-line-strong text-ink-soft',
        className,
      )}
      {...rest}
    >
      {children}
    </kbd>
  );
}
