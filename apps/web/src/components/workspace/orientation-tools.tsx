'use client';

import { RotateCcw, RotateCw, Wand2 } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { buttonClassName } from '@/components/ui/button.tsx';
import { cx } from '@/lib/cx.ts';
import type { Axis, Rotation } from '@/lib/model/orient.ts';

export interface OrientationToolsProps {
  rotation: Rotation;
  onAuto: () => void;
  onRotate: (axis: Axis) => void;
  onReset: () => void;
  /** No geometry in memory (after a reload). */
  disabled?: boolean;
  className?: string;
}

const AXES: readonly Axis[] = ['x', 'y', 'z'];

/**
 * Auto (largest stable flat side down), a quarter turn about X, Y or Z, and back to the file's own
 * orientation. A row of square controls on paper under the stage; the current angles in mono.
 */
export function OrientationTools({
  rotation,
  onAuto,
  onRotate,
  onReset,
  disabled = false,
  className,
}: OrientationToolsProps) {
  const t = useTranslations('workspace.orient');
  const format = useFormatter();
  const control = cx(
    buttonClassName('secondary', { inert: disabled }),
    // Tighter on phones, so the five tools stay on one row at 390 px.
    'min-w-11 px-3 pointer-coarse:h-11 max-sm:gap-1.5 max-sm:px-2.5 [&_svg]:size-4',
  );
  const deg = (n: number) => format.number(n, { maximumFractionDigits: 1 });

  return (
    <div
      role="toolbar"
      aria-label={t('label')}
      className={cx('flex flex-wrap items-center gap-x-4 gap-y-2', className)}
    >
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          className={control}
          disabled={disabled}
          aria-label={t('autoLabel')}
          title={t('autoLabel')}
          onClick={onAuto}
        >
          <Wand2 aria-hidden="true" strokeWidth={1.75} />
          {t('auto')}
        </button>
        {AXES.map((axis) => (
          <button
            key={axis}
            type="button"
            className={cx(control, 'font-mono')}
            disabled={disabled}
            aria-label={t('rotate', { axis: axis.toUpperCase() })}
            title={t('rotate', { axis: axis.toUpperCase() })}
            onClick={() => onRotate(axis)}
          >
            <RotateCw aria-hidden="true" strokeWidth={1.75} />
            {axis.toUpperCase()}
          </button>
        ))}
        <button
          type="button"
          className={control}
          disabled={disabled}
          aria-label={t('resetLabel')}
          title={t('resetLabel')}
          onClick={onReset}
        >
          <RotateCcw aria-hidden="true" strokeWidth={1.75} />
          {t('reset')}
        </button>
      </div>
      <p className="font-mono text-[12px] leading-4 tracking-[0.02em] text-ink-soft">
        {t('current', { x: deg(rotation[0]), y: deg(rotation[1]), z: deg(rotation[2]) })}
      </p>
    </div>
  );
}
