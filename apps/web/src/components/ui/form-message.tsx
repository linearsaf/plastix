import { CircleAlert, CircleCheck } from 'lucide-react';
import type { ReactNode } from 'react';
import { cx } from '@/lib/cx.ts';

/**
 * Result of a submit, announced to screen readers: `alert` for problems, `status` for success.
 */
export function FormMessage({
  kind,
  title,
  children,
  className,
}: {
  kind: 'error' | 'success';
  title?: string;
  children: ReactNode;
  className?: string;
}) {
  const Icon = kind === 'error' ? CircleAlert : CircleCheck;
  return (
    <div
      role={kind === 'error' ? 'alert' : 'status'}
      data-squircle={12}
      className={cx(
        'sq-control flex gap-3 border border-line border-l-2 bg-raised px-4 py-3 text-[14.5px] text-ink',
        kind === 'error' ? 'border-l-fail' : 'border-l-ok',
        className,
      )}
    >
      <Icon
        aria-hidden="true"
        className={cx('mt-0.5 size-[18px] shrink-0', kind === 'error' ? 'text-fail' : 'text-ok')}
        strokeWidth={1.75}
      />
      <div className="flex flex-col gap-1">
        {title && <p className="font-semibold">{title}</p>}
        <div>{children}</div>
      </div>
    </div>
  );
}
