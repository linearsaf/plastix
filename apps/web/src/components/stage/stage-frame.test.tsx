import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { CHECKS, type Check, type CheckState } from '@/lib/model-state.ts';
import id from '../../../messages/id.json';
import { StageFrame } from './stage-frame.tsx';

const checks = Object.fromEntries(CHECKS.map((check) => [check, 'pass'])) as Record<Check, CheckState>;

function frame(stageMode: 'light' | 'dark') {
  return render(
    <NextIntlClientProvider locale="id" messages={id}>
      <StageFrame
        fileLabel="x.stl"
        checks={checks}
        stageMode={stageMode}
        onChooseFile={() => {}}
        onStageModeChange={() => {}}
      >
        <div />
      </StageFrame>
    </NextIntlClientProvider>,
  );
}

describe('StageFrame focus ring', () => {
  it('the file button uses an ink ring on the light stage and a glacier ring on the dark stage', () => {
    const { unmount } = frame('light');
    const light = screen.getByRole('button', { name: /Tarik|Pilih/ });
    expect(light.className).toContain('focus-visible:outline-ink');
    unmount();
    frame('dark');
    const dark = screen.getByRole('button', { name: /Tarik|Pilih/ });
    expect(dark.className).toContain('focus-visible:outline-glacier');
    expect(dark.className).not.toContain('focus-visible:outline-ink');
  });
});
