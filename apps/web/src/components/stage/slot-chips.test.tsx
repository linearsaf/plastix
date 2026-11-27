import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { DEMO_FILAMENTS } from '@/lib/demo-filaments.ts';
import type { DemoMaterial } from '@/lib/demo-quote.ts';
import id from '../../../messages/id.json';
import { SlotChips } from './slot-chips.tsx';

const colour = (material: DemoMaterial, label: string) => {
  const found = DEMO_FILAMENTS[material].find((f) => f.label === label);
  if (!found) throw new Error(`no ${label} in ${material}`);
  return found.id;
};

function Harness({
  material = 'pla',
  initial,
  onChange,
}: {
  material?: DemoMaterial;
  initial: string[];
  onChange?: (slot: number, colorId: string) => void;
}) {
  const [slots, setSlots] = useState(initial);
  return (
    <NextIntlClientProvider locale="id" messages={id}>
      <div style={{ position: 'relative' }}>
        <SlotChips
          material={material}
          slots={slots}
          onChange={(slot, colorId) => {
            onChange?.(slot, colorId);
            setSlots((current) => current.map((c, i) => (i === slot ? colorId : c)));
          }}
        />
      </div>
      <button type="button">elsewhere</button>
    </NextIntlClientProvider>
  );
}

const twoSlots = [colour('pla', 'Hijau'), colour('pla', 'Putih')];

describe('SlotChips', () => {
  it('labels the row with the material and gives each AMS slot a chip', () => {
    render(<Harness initial={twoSlots} />);

    const group = screen.getByRole('group', { name: 'Warna filamen PLA' });
    expect(group.textContent).toContain('PLA');
    expect(within(group).getByRole('button', { name: 'Slot 1: Hijau' })).toBeTruthy();
    expect(within(group).getByRole('button', { name: 'Slot 2: Putih' })).toBeTruthy();
  });

  it('opens the material’s sample colours as a radiogroup with the slot’s colour checked', async () => {
    const user = userEvent.setup();
    render(<Harness initial={twoSlots} />);
    const chip = screen.getByRole('button', { name: 'Slot 2: Putih' });

    await user.click(chip);

    const dialog = screen.getByRole('dialog', { name: 'Slot 2 · PLA' });
    expect(chip.getAttribute('aria-expanded')).toBe('true');
    const group = within(dialog).getByRole('radiogroup');
    expect(within(group).getAllByRole('radio')).toHaveLength(DEMO_FILAMENTS.pla.length);
    const putih = within(group).getByRole('radio', { name: 'Putih' });
    expect(putih.getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(putih);
    // Sample stock, never mistaken for live stock.
    expect(dialog.textContent?.toLowerCase()).toContain('contoh');
  });

  it('picks the next colour with an arrow key, recolours the slot and announces it politely', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness initial={twoSlots} onChange={onChange} />);

    await user.click(screen.getByRole('button', { name: 'Slot 1: Hijau' }));
    await user.keyboard('{ArrowRight}');

    const next = DEMO_FILAMENTS.pla[1] as (typeof DEMO_FILAMENTS.pla)[number];
    expect(onChange).toHaveBeenCalledWith(0, next.id);
    expect(screen.getByRole('radio', { name: next.label }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('button', { name: `Slot 1: ${next.label}` })).toBeTruthy();
    expect(screen.getByText(`Slot 1: ${next.label}`, { selector: '[aria-live="polite"]' })).toBeTruthy();
  });

  it('closes with Escape and returns focus to the chip', async () => {
    const user = userEvent.setup();
    render(<Harness initial={twoSlots} />);
    const chip = screen.getByRole('button', { name: 'Slot 2: Putih' });

    await user.click(chip);
    await user.keyboard('{Escape}');

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(chip.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(chip);
  });

  it('picks a clicked colour, closes and returns focus to the chip', async () => {
    const user = userEvent.setup();
    render(<Harness initial={twoSlots} />);

    await user.click(screen.getByRole('button', { name: 'Slot 1: Hijau' }));
    await user.click(screen.getByRole('radio', { name: 'Oranye' }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Slot 1: Oranye' }));
  });

  it('closes when the pointer goes down outside the list', async () => {
    const user = userEvent.setup();
    render(<Harness initial={twoSlots} />);

    await user.click(screen.getByRole('button', { name: 'Slot 1: Hijau' }));
    fireEvent.pointerDown(screen.getByRole('button', { name: 'elsewhere' }));

    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows one chip for a single-colour material, whatever the model’s slots', () => {
    render(<Harness material="abs" initial={[colour('abs', 'Hitam'), colour('abs', 'Putih')]} />);

    expect(screen.getByRole('group', { name: 'Warna filamen ABS' })).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /^Slot/ })).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Slot 1: Hitam' })).toBeTruthy();
  });
});
