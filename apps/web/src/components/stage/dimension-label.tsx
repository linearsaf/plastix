import type { CSSProperties, Ref } from 'react';
import { cx } from '@/lib/cx.ts';
import type { LabelPlacement } from '@/lib/plate-geometry.ts';
import type { StageMode } from './stage-frame.tsx';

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
  stageMode?: StageMode;
  /** For the 3D stage, which writes the counting number straight into this span every frame. */
  valueRef?: Ref<HTMLSpanElement>;
  className?: string;
}

/** A dimension's number in squircle badge Fragment Mono, adapting between Light Studio and Cool Dark. */
export function DimensionLabel({
  value,
  placement,
  stageMode = 'light',
  valueRef,
  className,
}: DimensionLabelProps) {
  return (
    <span
      aria-hidden="true"
      data-squircle={8}
      className={cx(
        'sq-badge pointer-events-none block border px-2 py-1 font-mono text-[11.5px] font-semibold leading-none whitespace-nowrap shadow-sm select-none',
        stageMode === 'light'
          ? 'border-line bg-raised text-slate'
          : 'border-ink-soft/40 bg-stage-dark-badge text-paper',
        className,
      )}
      style={PLACEMENT[placement]}
    >
      <span ref={valueRef}>{value}</span>
      <span
        className={cx('ml-[0.3em] font-normal', stageMode === 'light' ? 'text-ink-soft' : 'text-paper/70')}
      >
        mm
      </span>
    </span>
  );
}
