import type { ComponentProps } from 'react';
import { cx } from '@/lib/cx.ts';
import type { Tone } from './tone.ts';

export interface KbdProps extends ComponentProps<'kbd'> {
  tone?: Tone;
}

/** Key cap for shortcuts ("Ctrl K", "Esc"): squircle box, Fragment Mono. */
export function Kbd({ tone = 'paper', className, children, ...rest }: KbdProps) {
  return (
    <kbd
      data-squircle={7}
      className={cx(
        'sq-swatch inline-flex h-[22px] min-w-[22px] shrink-0 items-center justify-center border px-2 font-mono text-[11px] leading-none',
        tone === 'dark' ? 'border-paper/25 bg-paper/10 text-paper/75' : 'border-line bg-paper text-ink-soft',
        className,
      )}
      {...rest}
    >
      {children}
    </kbd>
  );
}
