import { render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it } from 'vitest';
import type { Check, CheckState } from '@/lib/model-state.ts';
import en from '../../../messages/en.json';
import id from '../../../messages/id.json';
import { StageChecks } from './stage-checks.tsx';

const ALL_PASS: Record<Check, CheckState> = {
  fileValid: 'pass',
  watertight: 'pass',
  fitsPlate: 'pass',
  detail: 'pass',
  material: 'pass',
  sliced: 'pass',
};

function renderChecks(checks: Record<Check, CheckState>, locale: 'id' | 'en' = 'id') {
  const { container } = render(
    <NextIntlClientProvider locale={locale} messages={locale === 'id' ? id : en}>
      <StageChecks checks={checks} stageMode="dark" />
    </NextIntlClientProvider>,
  );
  return container.querySelector('details') as HTMLDetailsElement;
}

describe('StageChecks', () => {
  it('folds six passed checks into one closed "ready to print" summary', () => {
    const details = renderChecks(ALL_PASS);

    expect(details.open).toBe(false);
    expect(within(details).getByText('Siap cetak · 6 pemeriksaan lolos')).toBeTruthy();
    // The technical list is still there for makers who open it.
    expect(within(details).getAllByRole('listitem')).toHaveLength(6);
  });

  it('counts what passed while the rest waits for slicing', () => {
    renderChecks({
      ...ALL_PASS,
      watertight: 'pending',
      detail: 'pending',
      material: 'pending',
      sliced: 'pending',
    });

    expect(screen.getByText('2 dari 6 pemeriksaan lolos · sisanya saat slicing')).toBeTruthy();
  });

  it('opens on a failure and explains the fix in plain words', () => {
    const details = renderChecks({ ...ALL_PASS, fitsPlate: 'fail' });

    expect(details.open).toBe(true);
    expect(screen.getByText('1 pemeriksaan perlu diperbaiki')).toBeTruthy();
    expect(screen.getByText(/Perkecil skalanya atau bagi jadi beberapa bagian/)).toBeTruthy();
  });

  it('speaks English on /en', () => {
    renderChecks(ALL_PASS, 'en');

    expect(screen.getByText('Ready to print · 6 checks passed')).toBeTruthy();
  });
});
