import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { Chip } from './chip.tsx';
import { cellHover } from './tone.ts';

describe('interactive cell hover', () => {
  it('gives a linked chip the glacier border hover and raised background', () => {
    render(
      <NextIntlClientProvider locale="id" messages={{}}>
        <Chip href="/library">Gadget</Chip>
      </NextIntlClientProvider>,
    );
    const classes = screen.getByRole('link', { name: 'Gadget' }).className;
    for (const token of cellHover.paper.split(' ')) expect(classes).toContain(token);
    expect(cellHover.paper).toContain('hover:border-glacier-deep');
    expect(cellHover.dark).toContain('hover:inset-ring-glacier');
  });

  it('gives a plain, non-link chip no hover', () => {
    render(<Chip>Gadget</Chip>);
    expect(screen.getByText('Gadget').closest('span.inline-flex')?.className).not.toContain('hover:');
  });
});
