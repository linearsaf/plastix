import { useTranslations } from 'next-intl';
import { cx } from '@/lib/cx.ts';
import type { DemoMaterial } from '@/lib/demo-quote.ts';

/*
 * Static isometric drawing of the P1S plate with the sample model (stand-hp-meja.stl). It stands
 * in for the 3D stage until Task 5, then serves as its no-WebGL fallback. Geometry is authored in
 * millimetres and projected, so the plate, its 32 mm grid and the 6 mm margin stay to scale.
 */

type Vec3 = readonly [x: number, y: number, z: number];

const VIEW_W = 640;
const VIEW_H = 400;
const PLATE_MM = 256;
const MARGIN_MM = 6;
const GRID_MM = 32;
const PLATE_THICKNESS_MM = 4;

/** Screen position of plate corner (0, 0, 0) and px per mm along each projected axis. */
const ORIGIN_X = VIEW_W / 2;
const ORIGIN_Y = 40;
const KX = 1.125;
const KY = 0.625;
const KZ = 1;

function project([x, y, z]: Vec3): [number, number] {
  return [ORIGIN_X + (x - y) * KX, ORIGIN_Y + (x + y) * KY - z * KZ];
}

function pts(...corners: Vec3[]): string {
  return corners
    .map((c) =>
      project(c)
        .map((n) => Math.round(n * 100) / 100)
        .join(','),
    )
    .join(' ');
}

function line(a: Vec3, b: Vec3) {
  const [x1, y1] = project(a);
  const [x2, y2] = project(b);
  return { x1, y1, x2, y2 };
}

/** Faces of an axis-aligned box seen from +x/+y/+z: the only three the camera can see. */
function boxFaces([x0, y0, z0]: Vec3, [x1, y1, z1]: Vec3) {
  return {
    top: pts([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]),
    front: pts([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]),
    side: pts([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]),
  };
}

// Sample model, 72 (x) × 96 (y) × 118 (z) mm, centred on the plate.
const MX0 = 92;
const MX1 = 164;
const MY0 = 80;
const MY1 = 176;

const base = boxFaces([MX0, MY0, 0], [MX1, MY1, 10]);
const lip = boxFaces([MX0, 160, 10], [MX1, MY1, 24]);
/** Back rest leans back 12 mm: cross-section in (y, z), extruded along x. */
const rest = {
  top: pts([MX0, 68, 118], [MX1, 68, 118], [MX1, 84, 118], [MX0, 84, 118]),
  front: pts([MX0, 96, 10], [MX1, 96, 10], [MX1, 84, 118], [MX0, 84, 118]),
  side: pts([MX1, MY0, 10], [MX1, 96, 10], [MX1, 84, 118], [MX1, 68, 118]),
};
const parts = [base, rest, lip];

const plate = {
  top: pts([0, 0, 0], [PLATE_MM, 0, 0], [PLATE_MM, PLATE_MM, 0], [0, PLATE_MM, 0]),
  front: pts(
    [0, PLATE_MM, -PLATE_THICKNESS_MM],
    [PLATE_MM, PLATE_MM, -PLATE_THICKNESS_MM],
    [PLATE_MM, PLATE_MM, 0],
    [0, PLATE_MM, 0],
  ),
  side: pts(
    [PLATE_MM, 0, -PLATE_THICKNESS_MM],
    [PLATE_MM, PLATE_MM, -PLATE_THICKNESS_MM],
    [PLATE_MM, PLATE_MM, 0],
    [PLATE_MM, 0, 0],
  ),
  margin: pts(
    [MARGIN_MM, MARGIN_MM, 0],
    [PLATE_MM - MARGIN_MM, MARGIN_MM, 0],
    [PLATE_MM - MARGIN_MM, PLATE_MM - MARGIN_MM, 0],
    [MARGIN_MM, PLATE_MM - MARGIN_MM, 0],
  ),
  /** Contact shadow: the footprint nudged away from a top-left light. */
  shadow: pts([MX0 + 6, MY0 - 14, 0], [MX1 + 10, MY0 - 14, 0], [MX1 + 10, MY1 - 4, 0], [MX0 + 6, MY1 - 4, 0]),
};

const gridLines = Array.from({ length: PLATE_MM / GRID_MM - 1 }, (_, i) => (i + 1) * GRID_MM).flatMap((d) => [
  line([d, 0, 0], [d, PLATE_MM, 0]),
  line([0, d, 0], [PLATE_MM, d, 0]),
]);

/** Dimension lines (chartreuse): width along x, depth along y, height along z. */
const TICK_MM = 5;
const DIM_OFFSET_MM = 14;
const dims = {
  width: {
    main: line([MX0, MY1 + DIM_OFFSET_MM, 0], [MX1, MY1 + DIM_OFFSET_MM, 0]),
    ticks: [MX0, MX1].map((x) =>
      line([x, MY1 + DIM_OFFSET_MM - TICK_MM, 0], [x, MY1 + DIM_OFFSET_MM + TICK_MM, 0]),
    ),
    label: project([(MX0 + MX1) / 2, MY1 + DIM_OFFSET_MM + 20, 0]),
    text: '72',
  },
  depth: {
    main: line([MX1 + DIM_OFFSET_MM, MY0, 0], [MX1 + DIM_OFFSET_MM, MY1, 0]),
    ticks: [MY0, MY1].map((y) =>
      line([MX1 + DIM_OFFSET_MM - TICK_MM, y, 0], [MX1 + DIM_OFFSET_MM + TICK_MM, y, 0]),
    ),
    label: project([MX1 + DIM_OFFSET_MM + 22, (MY0 + MY1) / 2, 0]),
    text: '96',
  },
  height: {
    main: line([MX1 + 16, 68, 0], [MX1 + 16, 68, 118]),
    ticks: [0, 118].map((z) => {
      const [x, y] = project([MX1 + 16, 68, z]);
      return { x1: x - 6, y1: y, x2: x + 6, y2: y };
    }),
    label: project([MX1 + 16, 68, 59]).map((n, i) => (i === 0 ? n + 30 : n)) as [number, number],
    text: '118',
  },
};

const mix = (a: string, pct: number, b: string, space = 'oklab') =>
  `color-mix(in ${space}, var(--color-${a}) ${pct}%, var(--color-${b}))`;
const alpha = (a: string, pct: number) => `color-mix(in srgb, var(--color-${a}) ${pct}%, transparent)`;

/** Face shading per filament: top lit, front (+y) mid, side (+x) in shade. */
const FACES: Record<DemoMaterial, { top: string; front: string; side: string; edge: string }> = {
  pla: {
    top: mix('forest', 56, 'chartreuse', 'oklch'),
    front: mix('forest', 70, 'chartreuse', 'oklch'),
    side: mix('forest', 84, 'chartreuse', 'oklch'),
    edge: 'var(--color-chartreuse)',
  },
  petg: {
    top: alpha('paper', 32),
    front: alpha('paper', 20),
    side: alpha('paper', 12),
    edge: alpha('paper', 85),
  },
  abs: {
    top: mix('plum', 52, 'paper'),
    front: mix('plum', 68, 'paper'),
    side: mix('plum', 82, 'paper'),
    edge: 'var(--color-chartreuse)',
  },
  tpu: {
    top: mix('coral', 72, 'paper'),
    front: 'var(--color-coral)',
    side: mix('coral', 74, 'plum'),
    edge: 'var(--color-chartreuse)',
  },
};

const pct = ([x, y]: readonly [number, number]) => ({
  left: `${(x / VIEW_W) * 100}%`,
  top: `${(y / VIEW_H) * 100}%`,
});

export interface PlateFallbackProps {
  /** Filament the sample model is drawn in. */
  material?: DemoMaterial;
  /** Sizing from the stage; full width when omitted. The box keeps the drawing's 8:5 ratio. */
  className?: string;
}

/** The P1S plate (256 × 256 mm, 6 mm margin) with the measured sample model, as an SVG. */
export function PlateFallback({ material = 'pla', className }: PlateFallbackProps) {
  const t = useTranslations('home.stage');
  const face = FACES[material];
  const faceTransition = 'transition-[fill,stroke] duration-(--duration-base) ease-out';

  return (
    <div className={cx('relative aspect-[8/5]', className ?? 'w-full')}>
      <svg
        role="img"
        aria-label={t('plateAlt')}
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        className="absolute inset-0 size-full overflow-visible"
        fill="none"
      >
        <polygon points={plate.front} style={{ fill: mix('forest', 55, 'plum', 'srgb') }} />
        <polygon points={plate.side} style={{ fill: mix('forest', 30, 'plum', 'srgb') }} />
        <polygon
          points={plate.top}
          style={{ fill: alpha('forest', 38), stroke: alpha('paper', 45) }}
          strokeWidth={1.5}
          strokeLinejoin="round"
        />
        <g style={{ stroke: alpha('paper', 14) }} strokeWidth={1}>
          {gridLines.map((l) => (
            <line key={`${l.x1},${l.y1},${l.x2},${l.y2}`} {...l} />
          ))}
        </g>
        <polygon
          points={plate.margin}
          style={{ stroke: alpha('chartreuse', 45) }}
          strokeWidth={1}
          strokeDasharray="5 6"
        />
        <polygon points={plate.shadow} style={{ fill: alpha('plum', 55) }} />

        <g strokeWidth={1.2} strokeLinejoin="round">
          {parts.map((part) => (
            <g key={part.top} className={faceTransition} style={{ stroke: face.edge }}>
              <polygon points={part.front} className={faceTransition} style={{ fill: face.front }} />
              <polygon points={part.side} className={faceTransition} style={{ fill: face.side }} />
              <polygon points={part.top} className={faceTransition} style={{ fill: face.top }} />
            </g>
          ))}
        </g>

        <g style={{ stroke: 'var(--color-chartreuse)' }} strokeWidth={1}>
          {Object.values(dims).map((dim) => (
            <g key={dim.text}>
              <line {...dim.main} />
              {dim.ticks.map((tick) => (
                <line key={`${tick.x1},${tick.y1}`} {...tick} />
              ))}
            </g>
          ))}
        </g>
      </svg>
      {Object.values(dims).map((dim) => (
        <span
          key={dim.text}
          aria-hidden="true"
          className="absolute -translate-x-1/2 -translate-y-1/2 font-mono text-[12px] leading-none whitespace-nowrap text-chartreuse sm:text-[13px]"
          style={pct(dim.label)}
        >
          {dim.text}
          <span className="text-chartreuse/70"> mm</span>
        </span>
      ))}
    </div>
  );
}
