'use client';

import { Check } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { cx } from '@/lib/cx.ts';

export interface RightsCheckProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Id of the text that explains why files wait for this box (the dropzone's hint). */
  describedBy?: string;
  className?: string;
}

/**
 * The printing-rights statement (PRD §11): no file is accepted until it is ticked. Works on both
 * the raised dropzone card and the Glacier Blue panel; the whole label is the touch target.
 */
export function RightsCheck({ checked, onChange, describedBy, className }: RightsCheckProps) {
  const t = useTranslations('workspace.rights');
  return (
    <label
      className={cx(
        'group flex min-h-11 cursor-pointer items-start gap-3 py-1.5 text-[13.5px] leading-5 text-ink select-none',
        className,
      )}
    >
      <span className="relative mt-px grid size-5 shrink-0 place-items-center">
        <input
          type="checkbox"
          data-squircle={7}
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
          aria-describedby={describedBy}
          className="sq-swatch peer absolute inset-0 size-full cursor-pointer appearance-none border border-ink/45 bg-raised/80 transition-[background-color,border-color] duration-(--duration-fast) ease-out checked:border-racing checked:bg-racing group-hover:border-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        />
        <Check
          aria-hidden="true"
          strokeWidth={2.5}
          className="pointer-events-none relative size-3.5 text-raised opacity-0 peer-checked:opacity-100"
        />
      </span>
      <span className="text-pretty">{t('label')}</span>
    </label>
  );
}
