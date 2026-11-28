/**
 * Apple continuous corners (superellipse, Figma smoothing ~60%) helpers.
 * Native CSS `corner-shape: squircle` is used whenever supported; otherwise `buildSquirclePath`
 * generates a responsive SVG `clip-path: path(...)` curve without touching native boxes.
 */

export function supportsNativeSquircle(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof CSS !== 'undefined' &&
    typeof CSS.supports === 'function' &&
    CSS.supports('corner-shape', 'squircle')
  );
}

export function buildSquirclePath(width: number, height: number, radiusInput: number): string {
  if (width <= 0 || height <= 0 || radiusInput <= 0) {
    return `M 0,0 L ${Math.max(0, width)},0 L ${Math.max(0, width)},${Math.max(0, height)} L 0,${Math.max(0, height)} Z`;
  }
  const radius = Math.min(radiusInput, width / 2, height / 2);
  const s = Math.min(radius * 1.52, width / 2, height / 2);
  const c1 = radius * 0.45;
  const c2 = radius * 0.14;
  return [
    `M ${s},0`,
    `L ${width - s},0`,
    `C ${width - radius + c1},0 ${width - c2},${c2} ${width - c2},${c2}`,
    `C ${width},${radius - c1} ${width},${s} ${width},${s}`,
    `L ${width},${height - s}`,
    `C ${width},${height - radius + c1} ${width - c2},${height - c2} ${width - c2},${height - c2}`,
    `C ${width - radius + c1},${height} ${width - s},${height} ${width - s},${height}`,
    `L ${s},${height}`,
    `C ${radius - c1},${height} ${c2},${height - c2} ${c2},${height - c2}`,
    `C 0,${height - radius + c1} 0,${height - s} 0,${height - s}`,
    `L 0,${s}`,
    `C 0,${radius - c1} ${c2},${c2} ${c2},${c2}`,
    `C ${radius - c1},0 ${s},0 ${s},0 Z`,
  ].join(' ');
}
