import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { SwatchGroup } from './swatch-group.tsx';

const options = [
  { id: 'pla', label: 'PLA Carbon', color: 'ink' },
  { id: 'petg', label: 'PETG Polar', color: 'paper' },
  { id: 'abs', label: 'ABS Glacier', color: 'glacier' },
  { id: 'tpu', label: 'TPU Racing', color: 'racing' },
] as const;

type Material = (typeof options)[number]['id'];

function Harness({ onChange }: { onChange: (id: Material) => void }) {
  const [value, setValue] = useState<Material>('pla');
  return (
    <SwatchGroup
      label="Material & warna"
      options={options}
      value={value}
      onChange={(id) => {
        onChange(id);
        setValue(id);
      }}
    />
  );
}

describe('SwatchGroup', () => {
  it('exposes a labelled radiogroup with a single tab stop on the checked option', () => {
    render(<Harness onChange={() => {}} />);

    const group = screen.getByRole('radiogroup', { name: 'Material & warna' });
    const radios = screen.getAllByRole('radio');
    expect(group.contains(radios[0] as HTMLElement)).toBe(true);
    expect(radios).toHaveLength(4);
    expect(radios.map((r) => r.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false', 'false']);
    expect(radios.map((r) => r.tabIndex)).toEqual([0, -1, -1, -1]);
  });

  it('moves focus and selection to the next option on ArrowRight', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);

    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('radio', { name: 'PLA Carbon' }));

    await user.keyboard('{ArrowRight}');

    const second = screen.getByRole('radio', { name: 'PETG Polar' });
    expect(onChange).toHaveBeenCalledWith('petg');
    expect(second.getAttribute('aria-checked')).toBe('true');
    expect(second.tabIndex).toBe(0);
    expect(document.activeElement).toBe(second);
  });

  it('selects an option on click without re-firing for the checked one', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);

    await user.click(screen.getByRole('radio', { name: 'PLA Carbon' }));
    expect(onChange).not.toHaveBeenCalled();

    await user.click(screen.getByRole('radio', { name: 'TPU Racing' }));
    expect(onChange).toHaveBeenCalledWith('tpu');
    expect(screen.getByRole('radio', { name: 'TPU Racing' }).getAttribute('aria-checked')).toBe('true');
  });
});
