import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Segmented } from './segmented.tsx';

const presets = [
  { id: 'detail', label: 'Detail', sub: '0,12' },
  { id: 'standar', label: 'Standar', sub: '0,20' },
  { id: 'cepat', label: 'Cepat', sub: '0,24' },
  { id: 'kuat', label: 'Kuat', sub: '35 %' },
] as const;

type Preset = (typeof presets)[number]['id'];

function Harness({ initial, onChange }: { initial: Preset; onChange: (id: Preset) => void }) {
  const [value, setValue] = useState<Preset>(initial);
  return (
    <Segmented
      label="Kualitas cetak"
      options={presets}
      value={value}
      onChange={(id) => {
        onChange(id);
        setValue(id);
      }}
    />
  );
}

function checkedStates() {
  return screen.getAllByRole('radio').map((r) => r.getAttribute('aria-checked'));
}

describe('Segmented', () => {
  it('renders a labelled radiogroup with each preset and its sub value', () => {
    render(<Harness initial="standar" onChange={() => {}} />);

    expect(screen.getByRole('radiogroup', { name: 'Kualitas cetak' })).toBeTruthy();
    expect(screen.getAllByRole('radio')).toHaveLength(4);
    expect(screen.getByText('0,20')).toBeTruthy();
    expect(checkedStates()).toEqual(['false', 'true', 'false', 'false']);
    expect(screen.getAllByRole('radio').map((r) => r.tabIndex)).toEqual([-1, 0, -1, -1]);
  });

  it('moves focus and selection to the next preset on ArrowRight', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness initial="detail" onChange={onChange} />);

    await user.tab();
    await user.keyboard('{ArrowRight}');

    const second = screen.getByRole('radio', { name: /Standar/ });
    expect(onChange).toHaveBeenLastCalledWith('standar');
    expect(second.getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(second);
  });

  it('wraps from the last preset to the first and back', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness initial="kuat" onChange={onChange} />);

    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('radio', { name: /Kuat/ }));

    await user.keyboard('{ArrowRight}');
    expect(onChange).toHaveBeenLastCalledWith('detail');
    expect(checkedStates()).toEqual(['true', 'false', 'false', 'false']);
    expect(document.activeElement).toBe(screen.getByRole('radio', { name: /Detail/ }));

    await user.keyboard('{ArrowLeft}');
    expect(onChange).toHaveBeenLastCalledWith('kuat');
    expect(checkedStates()).toEqual(['false', 'false', 'false', 'true']);
  });

  it('treats ArrowDown/ArrowUp like next/previous and Home/End as first/last', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness initial="standar" onChange={onChange} />);

    await user.tab();
    await user.keyboard('{ArrowDown}');
    expect(onChange).toHaveBeenLastCalledWith('cepat');
    await user.keyboard('{ArrowUp}');
    expect(onChange).toHaveBeenLastCalledWith('standar');
    await user.keyboard('{End}');
    expect(onChange).toHaveBeenLastCalledWith('kuat');
    await user.keyboard('{Home}');
    expect(onChange).toHaveBeenLastCalledWith('detail');
    expect(document.activeElement).toBe(screen.getByRole('radio', { name: /Detail/ }));
  });
});

describe('Segmented sub values on Glacier', () => {
  it('keep a solid colour (no opacity fade) so the secondary text stays readable', () => {
    render(
      <Segmented label="Kualitas" tone="glacier" options={presets} value="standar" onChange={() => {}} />,
    );
    const off = screen.getByText('0,12');
    expect(off.className).not.toMatch(/opacity/);
    expect(off.className).toContain('text-glacier-ink');
  });
});
