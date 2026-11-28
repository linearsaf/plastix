'use client';

import { useFormatter, useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button.tsx';
import type { UnitSuspicion } from '@/lib/model/units.ts';

export interface UnitPromptProps {
  suspicion: UnitSuspicion;
  /** Longest side as read from the file (mm). */
  largestMm: number;
  /** A suggested factor, or 1 for "Ukuran sudah benar". */
  onAnswer: (factor: number) => void;
}

const FACTOR_KEY: Record<string, 'factor10' | 'factor254' | 'factor01'> = {
  '10': 'factor10',
  '25.4': 'factor254',
  '0.1': 'factor01',
};

/**
 * A model whose size suggests another unit (the sandbox's own thresholds): ask before slicing, so
 * a 2 mm part saved in centimetres is never priced as a speck. Quoting waits for the answer.
 */
export function UnitPrompt({ suspicion, largestMm, onAnswer }: UnitPromptProps) {
  const t = useTranslations('workspace.units');
  const format = useFormatter();
  return (
    <fieldset className="m-0 flex min-w-0 flex-col gap-3 border-0 px-5 py-4">
      <legend className="float-left mb-3 p-0 text-[13.5px] leading-5 font-semibold text-pretty text-ink">
        {t(suspicion.kind, { size: format.number(largestMm, { maximumFractionDigits: 2 }) })}
      </legend>
      <div className="flex flex-wrap gap-2">
        {suspicion.suggestions.map((factor) => {
          const key = FACTOR_KEY[String(factor)];
          return key ? (
            <Button
              key={factor}
              variant="primary"
              tone="glacier"
              onClick={() => onAnswer(factor)}
              className="pointer-coarse:h-11"
            >
              {t(key)}
            </Button>
          ) : null;
        })}
        <Button
          variant="secondary"
          tone="glacier"
          onClick={() => onAnswer(1)}
          className="pointer-coarse:h-11"
        >
          {t('keep')}
        </Button>
      </div>
    </fieldset>
  );
}
