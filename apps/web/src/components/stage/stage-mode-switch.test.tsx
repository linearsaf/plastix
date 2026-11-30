import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import id from '../../../messages/id.json';
import type { StageMode } from './stage-frame.tsx';
import { StageModeSwitch } from './stage-mode-switch.tsx';

function renderSwitch(value: StageMode = 'light') {
  const onChange = vi.fn();
  render(
    <NextIntlClientProvider locale="id" messages={id}>
      <StageModeSwitch value={value} onChange={onChange} />
    </NextIntlClientProvider>,
  );
  return { onChange };
}

describe('StageModeSwitch', () => {
  it('shows two toggle buttons and marks the current mode as pressed', () => {
    renderSwitch('dark');

    expect(screen.getByRole('button', { name: 'Light' }).getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByRole('button', { name: 'Dark' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('keeps the compact HUD size inside the stage', () => {
    renderSwitch();

    for (const name of ['Light', 'Dark']) {
      const button = screen.getByRole('button', { name });
      expect(button.className).toContain('px-2.5 py-1');
      expect(button.className).not.toContain('min-h-11');
    }
  });

  it('uses the squircle classes that match their data-squircle values', () => {
    renderSwitch();

    const group = screen.getByRole('group');
    expect(group.className).toContain('sq-mark');
    expect(group.getAttribute('data-squircle')).toBe('10');
    for (const name of ['Light', 'Dark']) {
      const button = screen.getByRole('button', { name });
      expect(button.className).toContain('sq-badge');
      expect(button.getAttribute('data-squircle')).toBe('8');
    }
  });

  it('reports the mode the visitor picks', async () => {
    const user = userEvent.setup();
    const { onChange } = renderSwitch('light');

    await user.click(screen.getByRole('button', { name: 'Dark' }));

    expect(onChange).toHaveBeenCalledWith('dark');
  });
});
