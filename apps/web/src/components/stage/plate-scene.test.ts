import { describe, expect, it } from 'vitest';
import { canvasStyle } from './plate-scene.tsx';

describe('canvasStyle', () => {
  it('keeps the interactive canvas on vertical pan', () => {
    expect(canvasStyle(true)).toEqual({ overflow: 'visible', touchAction: 'pan-y' });
  });

  it('lets every touch and pointer through a passive canvas', () => {
    const style = canvasStyle(false);
    expect(style).toHaveProperty('pointerEvents', 'none');
    expect(style).not.toHaveProperty('touchAction');
  });
});
