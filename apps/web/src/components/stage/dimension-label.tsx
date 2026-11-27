import type { CSSProperties, Ref } from 'react';
import { cx } from '@/lib/cx.ts';
import type { LabelPlacement } from '@/lib/plate-geometry.ts';

/** Offsets in screen pixels from the line's midpoint, so labels clear their line at any scale. */
const PLACEMENT: Record<LabelPlacement, CSSProperties> = {
  'below-right': { transform: 'translate(6px, 5px)' },
  'below-left': { transform: 'translate(calc(-100% - 6px), 5px)' },
  right: { transform: 'translate(10px, -50%)' },
};

export interface DimensionLabelProps {
  /** Already formatted number ("77,2"). */
  value: string;
  placement: LabelPlacement;
  /** For the 3D stage, which writes the counting number straight into this span every frame. */
  valueRef?: Ref<HTMLSpanElement>;
  className?: string;
}

/** A dimension's number in chartreuse Fragment Mono, the unit set softer. Decorative: aria-hidden. */
export function DimensionLabel({ value, placement, valueRef, className }: DimensionLabelProps) {
  return (
    <span
      aria-hidden="true"
      className={cx(
        'pointer-events-none block bg-forest/85 px-1.5 py-1 font-mono text-[12px] leading-none whitespace-nowrap text-chartreuse select-none sm:text-[13px]',
        className,
      )}
      style={PLACEMENT[placement]}
    >
      <span ref={valueRef}>{value}</span>
      <span className="ml-[0.3em] text-paper/85">mm</span>
    </span>
  );
}
