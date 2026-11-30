'use client';

import { Search } from 'lucide-react';
import { cx } from '@/lib/cx.ts';
import { Kbd } from './kbd.tsx';
import { focusRing, type Tone } from './tone.ts';

export interface SearchFieldProps {
  /** Prompt shown in the field; also the button's accessible name. */
  placeholder: string;
  /** Opens the search dialog. */
  onOpen: () => void;
  /** Key cap text; `Ctrl K` by default. */
  shortcut?: string;
  /** `aria-keyshortcuts` value: set by whoever owns the key listener, so it never promises a dead key. */
  keyShortcuts?: string;
  tone?: Tone;
  className?: string;
}

const surface: Record<Tone, string> = {
  paper: 'border-line bg-raised text-ink-soft hover:border-glacier-deep hover:text-ink',
  glacier: 'border-ink/20 bg-raised/80 text-ink hover:border-ink/45',
  dark: 'border-paper/20 bg-paper/5 text-paper/75 hover:border-glacier hover:text-paper',
};

/** A button dressed as an input: search icon, prompt and a Ctrl K key cap. Opens the search dialog. */
export function SearchField({
  placeholder,
  onOpen,
  shortcut = 'Ctrl K',
  keyShortcuts,
  tone = 'paper',
  className,
}: SearchFieldProps) {
  return (
    <button
      type="button"
      data-squircle={12}
      onClick={onOpen}
      aria-haspopup="dialog"
      aria-keyshortcuts={keyShortcuts}
      className={cx(
        'sq-control flex h-[38px] w-full min-w-0 cursor-pointer items-center gap-2.5 border pr-2 pl-3 text-left text-[14px]',
        'transition-[border-color,color,box-shadow] duration-(--duration-fast) ease-out',
        surface[tone],
        focusRing[tone],
        className,
      )}
    >
      <Search aria-hidden="true" className="size-4 shrink-0" strokeWidth={1.75} />
      <span className="min-w-0 flex-1 truncate">{placeholder}</span>
      <Kbd tone={tone} aria-hidden="true">
        {shortcut}
      </Kbd>
    </button>
  );
}
