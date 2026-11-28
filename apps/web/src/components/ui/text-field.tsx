import type { InputHTMLAttributes, ReactNode } from 'react';
import { cx } from '@/lib/cx.ts';
import { focusRing } from './tone.ts';

export interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id' | 'name'> {
  /** Stable id and name: password managers need them to store and autofill. */
  id: string;
  name: string;
  label: string;
  /** Persistent helper text (rules such as "at least 10 characters"), linked by aria-describedby. */
  hint?: string;
  /** Control inside the field's right edge, e.g. the show-password toggle. */
  trailing?: ReactNode;
}

/**
 * Labelled input on paper: raised, 1px hairline frame, squircle corners, 48px tall, 16px text so iOS
 * never zooms. Invalid style only after the user interacted (`:user-invalid`), never on load.
 */
export function TextField({ id, label, hint, trailing, className, ...input }: TextFieldProps) {
  const hintId = hint ? `${id}-hint` : undefined;
  return (
    <div className={cx('flex flex-col gap-1.5', className)}>
      <label htmlFor={id} className="text-[14px] font-medium text-ink">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          data-squircle={12}
          aria-describedby={hintId}
          {...input}
          className={cx(
            'sq-control h-12 w-full border border-line bg-raised px-3 text-base text-ink placeholder:text-ink-soft',
            'transition-[border-color] duration-(--duration-fast) ease-out hover:border-glacier-deep',
            'user-invalid:border-fail',
            focusRing.paper,
            trailing ? 'pr-12' : undefined,
          )}
        />
        {trailing && <div className="absolute inset-y-0 right-0 flex">{trailing}</div>}
      </div>
      {hint && (
        <p id={hintId} className="text-[13px] text-ink-soft">
          {hint}
        </p>
      )}
    </div>
  );
}
