import { CircleAlert, CircleCheck } from 'lucide-react';
import type { ReactNode } from 'react';
import { cx } from '@/lib/cx.ts';

/**
 * Result of a submit, announced to screen readers: `alert` for problems, `status` for success.
 * State is carried by the icon and the coral or forest rule, not by text colour (coral is not a
 * text colour on paper).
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
      className={cx(
        'flex gap-3 border-l-2 bg-raised px-4 py-3 text-[14.5px] text-forest',
        kind === 'error' ? 'border-coral' : 'border-forest',
        className,
      )}
    >
      <Icon
        aria-hidden="true"
        className={cx('mt-0.5 size-[18px] shrink-0', kind === 'error' ? 'text-coral' : 'text-forest')}
        strokeWidth={1.75}
      />
      <div className="flex flex-col gap-1">
        {title && <p className="font-semibold">{title}</p>}
        <div>{children}</div>
      </div>
    </div>
  );
}
