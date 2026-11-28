'use client';

import { LoaderCircle } from 'lucide-react';
import type { ButtonHTMLAttributes, ComponentProps, MouseEvent, ReactNode } from 'react';
import { type AppHref, Link } from '@/i18n/navigation.ts';
import { cx } from '@/lib/cx.ts';
import { focusRing, type Tone } from './tone.ts';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost';
export type ButtonSize = 'md' | 'lg';

interface ButtonBaseProps {
  variant: ButtonVariant;
  /** Surface the button sits on: `paper` (default) or `dark` (forest/plum panels). */
  tone?: Tone;
  size?: ButtonSize;
  /** Busy state: spinner over the label, `aria-busy`, clicks swallowed, focus kept. */
  loading?: boolean;
  className?: string;
  children: ReactNode;
}

type NativeButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, keyof ButtonBaseProps>;
type LinkProps = Omit<ComponentProps<typeof Link>, keyof ButtonBaseProps | 'href'>;

export type ButtonProps =
  | (ButtonBaseProps & NativeButtonProps & { href?: undefined })
  | (ButtonBaseProps & LinkProps & { href: AppHref });

const sizes: Record<ButtonSize, string> = {
  md: 'h-10 gap-2 px-4 text-[14.5px] font-semibold [&_svg]:size-4',
  lg: 'h-12 gap-2.5 px-[22px] text-base font-extrabold font-stretch-[112%] tracking-[-0.01em] [&_svg]:size-[18px]',
};

const looks: Record<ButtonVariant, Record<Tone, { rest: string; live: string }>> = {
  primary: {
    paper: {
      rest: 'gloss sweep border-transparent bg-forest text-chartreuse',
      live: 'hover:-translate-y-px hover:shadow-pop active:translate-y-0 active:scale-[0.98]',
    },
    dark: {
      rest: 'gloss sweep border-transparent bg-chartreuse text-forest',
      live: 'hover:-translate-y-px hover:shadow-pop-dark active:translate-y-0 active:scale-[0.98]',
    },
  },
  secondary: {
    paper: {
      rest: 'border-line-strong bg-raised text-forest',
      live: 'hover:-translate-y-px hover:border-forest hover:shadow-pop active:translate-y-0 active:scale-[0.98]',
    },
    dark: {
      rest: 'border-paper/30 bg-transparent text-paper',
      live: 'hover:-translate-y-px hover:border-paper/70 hover:bg-paper/5 hover:shadow-pop-dark active:translate-y-0 active:scale-[0.98]',
    },
  },
  ghost: {
    paper: {
      rest: 'border-transparent text-forest underline decoration-transparent decoration-2 underline-offset-[5px]',
      live: 'hover:decoration-cobalt',
    },
    dark: {
      rest: 'border-transparent text-paper underline decoration-transparent decoration-2 underline-offset-[5px]',
      live: 'hover:decoration-chartreuse',
    },
  },
};

/**
 * Square-cornered action. `primary` is glossy with a light sweep: forest/chartreuse on paper,
 * chartreuse/forest on dark panels. With `href` it renders the next-intl `Link`.
 */
/** The classes of a button, for elements that must stay plain (e.g. an `<a>` to an already localized path). */
export function buttonClassName(
  variant: ButtonVariant,
  options: {
    tone?: Tone;
    size?: ButtonSize;
    inert?: boolean;
    loading?: boolean;
    className?: string | undefined;
  } = {},
): string {
  const { tone = 'paper', size = 'md', inert = false, loading = false, className } = options;
  const look = looks[variant][tone];
  return cx(
    'relative inline-flex shrink-0 items-center justify-center border leading-none whitespace-nowrap select-none',
    'transition-[translate,scale,box-shadow,background-color,border-color,color,text-decoration-color] duration-(--duration-fast) ease-out',
    '[&_svg]:shrink-0',
    sizes[size],
    look.rest,
    focusRing[tone],
    // One cursor class per state: Tailwind's output order, not this list, would decide a tie.
    !inert && cx('cursor-pointer', look.live),
    loading && 'cursor-progress',
    !loading && inert && 'cursor-not-allowed opacity-45',
    className,
  );
}

export function Button(props: ButtonProps) {
  const { variant, tone = 'paper', size = 'md', loading = false, className, children } = props;
  const inert = loading || (props.href === undefined && Boolean(props.disabled));
  const classes = buttonClassName(variant, { tone, size, inert, loading, className });
  const content = (
    <>
      <span className={cx('inline-flex items-center gap-[inherit]', loading && 'opacity-0')}>{children}</span>
      {loading && (
        <span className="absolute inset-0 grid place-items-center" aria-hidden="true">
          <LoaderCircle className="animate-spin" strokeWidth={1.75} />
        </span>
      )}
    </>
  );

  if (props.href !== undefined) {
    const {
      variant: _v,
      tone: _t,
      size: _s,
      loading: _l,
      className: _c,
      children: _ch,
      href,
      ...rest
    } = props;
    return (
      <Link href={href} className={classes} aria-busy={loading || undefined} {...rest}>
        {content}
      </Link>
    );
  }

  const {
    variant: _v,
    tone: _t,
    size: _s,
    loading: _l,
    className: _c,
    children: _ch,
    href: _h,
    type = 'button',
    onClick,
    ...rest
  } = props;

  function handleClick(event: MouseEvent<HTMLButtonElement>) {
    if (loading) {
      event.preventDefault();
      return;
    }
    onClick?.(event);
  }

  return (
    <button
      type={type}
      className={classes}
      aria-busy={loading || undefined}
      aria-disabled={loading || undefined}
      onClick={handleClick}
      {...rest}
    >
      {content}
    </button>
  );
}
