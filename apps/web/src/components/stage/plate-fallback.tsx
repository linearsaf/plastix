import { useFormatter, useTranslations } from 'next-intl';
import { cx } from '@/lib/cx.ts';
import type { DemoMaterial } from '@/lib/demo-quote.ts';
import { MM_FORMAT } from '@/lib/model-state.ts';
import {
  dimensions,
  fitScale,
  GRID_LINES,
  MARGIN,
  PLATE_MM,
  PLATE_OUTLINE,
  PLATE_THICKNESS_MM,
  PRINTABLE,
  stageFrame,
  toCamera,
  type Vec2,
  type Vec3,
} from '@/lib/plate-geometry.ts';
import { DimensionLabel } from './dimension-label.tsx';

/*
 * The plate drawn in SVG: first paint while the 3D stage loads, and the stage itself when WebGL is
 * missing or fails. It uses the 3D scene's own geometry, camera and framing (plate-geometry.ts),
 * so the canvas lands exactly on top of it. Without a visitor model it shows the sample stand
 * (stand-hp-meja.stl) traced from the file; with one, that model's bounding box.
 */

const VIEW_W = 640;
const VIEW_H = 400;

/** The sample's bounding size, measured from public/samples/stand-hp-meja.stl. */
export const SAMPLE_SIZE_MM: Vec3 = [70, 80, 77.18];

type Project = (p: Vec3) => [number, number];

function projector(sizeMm: Vec3): Project {
  const frame = stageFrame(sizeMm);
  const scale = fitScale(frame, VIEW_W, VIEW_H);
  return (p) => {
    const [u, v] = toCamera(p);
    return [VIEW_W / 2 + (u - frame.u) * scale, VIEW_H / 2 - (v - frame.v) * scale];
  };
}

const fmt = (n: number) => Math.round(n * 100) / 100;

function points(project: Project, corners: readonly Vec3[]): string {
  return corners.map((c) => project(c).map(fmt).join(',')).join(' ');
}

function ring(project: Project, outline: readonly Vec2[], z: number): string {
  return `M${outline.map(([x, y]) => project([x, y, z]).map(fmt).join(',')).join('L')}Z`;
}

function segment(project: Project, [a, b]: readonly [Vec3, Vec3]) {
  const [x1, y1] = project(a);
  const [x2, y2] = project(b);
  return { x1: fmt(x1), y1: fmt(y1), x2: fmt(x2), y2: fmt(y2) };
}

/** Faces of an axis-aligned box the front-left camera sees: top, front (-y), left (-x). */
function boxFaces(project: Project, [x0, y0, z0]: Vec3, [x1, y1, z1]: Vec3) {
  return {
    top: points(project, [
      [x0, y0, z1],
      [x1, y0, z1],
      [x1, y1, z1],
      [x0, y1, z1],
    ]),
    front: points(project, [
      [x0, y0, z0],
      [x1, y0, z0],
      [x1, y0, z1],
      [x0, y0, z1],
    ]),
    left: points(project, [
      [x0, y0, z0],
      [x0, y1, z0],
      [x0, y1, z1],
      [x0, y0, z1],
    ]),
  };
}

type Faces = ReturnType<typeof boxFaces>;

/**
 * The sample stand from its STL: a 70 × 80 × 5 mm base, a front lip split by a cable slot, and a
 * back rest leaning 23 mm. Placed like the slicer does, centred on the plate; drawn back to front.
 */
function sampleParts(project: Project): Faces[] {
  const ox = PLATE_MM / 2 - SAMPLE_SIZE_MM[0] / 2;
  const oy = PLATE_MM / 2 - SAMPLE_SIZE_MM[1] / 2;
  const at = (x: number, y: number, z: number): Vec3 => [ox + x, oy + y, z];
  const box = (a: Vec3, b: Vec3) => boxFaces(project, at(...a), at(...b));
  // Back rest profile (y, z) from the file, extruded across the full width.
  const rest: [number, number][] = [
    [48.65, 5],
    [72.1, 77.18],
    [76.86, 75.64],
    [53.91, 5],
  ];
  const restFaces: Faces = {
    top: points(project, [
      at(0, 72.1, 77.18),
      at(70, 72.1, 77.18),
      at(70, 76.86, 75.64),
      at(0, 76.86, 75.64),
    ]),
    front: points(project, [at(0, 48.65, 5), at(70, 48.65, 5), at(70, 72.1, 77.18), at(0, 72.1, 77.18)]),
    left: points(
      project,
      rest.map(([y, z]) => at(0, y, z)),
    ),
  };
  return [
    box([0, 0, 0], [70, 80, 5]),
    restFaces,
    box([44, 6, 5], [70, 11, 18]),
    box([0, 6, 5], [26, 11, 18]),
  ];
}

const mix = (a: string, pct: number, b: string, space = 'oklab') =>
  `color-mix(in ${space}, var(--color-${a}) ${pct}%, var(--color-${b}))`;
const alpha = (a: string, pct: number) => `color-mix(in srgb, var(--color-${a}) ${pct}%, transparent)`;

/** Plate tones, shared in spirit with the 3D scene (plate-scene.tsx mixes the same tokens). */
const PLATE_TONE = {
  top: mix('forest', 38, 'plum', 'srgb'),
  wallLeft: mix('forest', 58, 'plum', 'srgb'),
  wallFront: mix('forest', 24, 'plum', 'srgb'),
  label: `color-mix(in srgb, var(--color-paper) 9%, ${mix('forest', 38, 'plum', 'srgb')})`,
  rim: alpha('paper', 30),
};

/** Face shading per filament: top lit, front (-y) mid, left (-x) in shade. */
const FACES: Record<DemoMaterial, { top: string; front: string; left: string; edge: string }> = {
  pla: {
    top: mix('forest', 56, 'chartreuse', 'oklch'),
    front: mix('forest', 70, 'chartreuse', 'oklch'),
    left: mix('forest', 84, 'chartreuse', 'oklch'),
    edge: 'var(--color-chartreuse)',
  },
  petg: {
    top: alpha('paper', 32),
    front: alpha('paper', 20),
    left: alpha('paper', 12),
    edge: alpha('paper', 85),
  },
  abs: {
    top: mix('plum', 52, 'paper'),
    front: mix('plum', 68, 'paper'),
    left: mix('plum', 82, 'paper'),
    edge: 'var(--color-chartreuse)',
  },
  tpu: {
    top: mix('coral', 72, 'paper'),
    front: 'var(--color-coral)',
    left: mix('coral', 74, 'plum'),
    edge: 'var(--color-chartreuse)',
  },
};

/** The sheet's side walls the camera sees, each toned by which way it faces. */
function walls(project: Project) {
  const outer = PLATE_OUTLINE.outer;
  return outer.flatMap((a, i) => {
    const b = outer[(i + 1) % outer.length] as Vec2;
    // Outward normal of a counter-clockwise ring is the edge direction turned right.
    const nx = b[1] - a[1];
    const ny = a[0] - b[0];
    // The camera sits at -x, -y: walls facing it have a negative normal sum.
    if (nx + ny >= 0) return [];
    const quad = points(project, [
      [a[0], a[1], 0],
      [b[0], b[1], 0],
      [b[0], b[1], -PLATE_THICKNESS_MM],
      [a[0], a[1], -PLATE_THICKNESS_MM],
    ]);
    return [{ quad, facing: nx < ny ? ('left' as const) : ('front' as const) }];
  });
}

const pct = ([x, y]: readonly [number, number]) => ({
  left: `${(x / VIEW_W) * 100}%`,
  top: `${(y / VIEW_H) * 100}%`,
});

export interface PlateFallbackProps {
  /** Filament the model is drawn in. */
  material?: DemoMaterial;
  /** The visitor's model: drawn as its bounding box. The sample stand when omitted. */
  model?: { name: string; sizeMm: readonly [number, number, number] } | undefined;
  /** Sizing from the stage; full width when omitted. The box keeps the drawing's 8:5 ratio. */
  className?: string;
}

/** The P1S plate (Bambu smooth PEI sheet, 256 × 256 mm, 6 mm margin) with the measured model. */
export function PlateFallback({ material = 'pla', model, className }: PlateFallbackProps) {
  const t = useTranslations('home.stage');
  const format = useFormatter();
  const sizeMm: Vec3 = model ? [model.sizeMm[0], model.sizeMm[1], model.sizeMm[2]] : SAMPLE_SIZE_MM;
  const project = projector(sizeMm);
  const face = FACES[material];
  const faceTransition = 'transition-[fill,stroke] duration-(--duration-base) ease-out';
  const mm = (n: number) => format.number(n, MM_FORMAT);

  const sheetTop = [PLATE_OUTLINE.outer, ...PLATE_OUTLINE.holes].map((o) => ring(project, o, 0)).join('');
  const sheetBottom = [PLATE_OUTLINE.outer, ...PLATE_OUTLINE.holes]
    .map((o) => ring(project, o, -PLATE_THICKNESS_MM))
    .join('');
  const grid = GRID_LINES.flatMap((d) => [
    segment(project, [
      [d, 0, 0],
      [d, PLATE_MM, 0],
    ]),
    segment(project, [
      [0, d, 0],
      [PLATE_MM, d, 0],
    ]),
  ]);

  const half = [PLATE_MM / 2 - sizeMm[0] / 2, PLATE_MM / 2 - sizeMm[1] / 2] as const;
  const far = [PLATE_MM / 2 + sizeMm[0] / 2, PLATE_MM / 2 + sizeMm[1] / 2] as const;
  const parts = model
    ? [boxFaces(project, [half[0], half[1], 0], [far[0], far[1], sizeMm[2]])]
    : sampleParts(project);
  /** Contact shadow: the footprint pushed back-right, away from the front-left light. */
  const shadow = points(project, [
    [half[0] + 3, half[1] + 6, 0],
    [far[0] + 9, half[1] + 6, 0],
    [far[0] + 9, far[1] + 10, 0],
    [half[0] + 3, far[1] + 10, 0],
  ]);
  const dims = dimensions(sizeMm);

  const label = model
    ? t('modelAlt', { name: model.name, x: mm(sizeMm[0]), y: mm(sizeMm[1]), z: mm(sizeMm[2]) })
    : t('plateAlt');

  return (
    <div className={cx('relative aspect-[8/5]', className ?? 'w-full')}>
      <svg
        role="img"
        aria-label={label}
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        className="absolute inset-0 size-full overflow-visible"
        fill="none"
      >
        <path d={sheetBottom} fillRule="evenodd" style={{ fill: PLATE_TONE.wallFront }} />
        {walls(project).map((wall) => (
          <polygon
            key={wall.quad}
            points={wall.quad}
            strokeWidth={0.6}
            strokeLinejoin="round"
            style={{
              fill: wall.facing === 'left' ? PLATE_TONE.wallLeft : PLATE_TONE.wallFront,
              stroke: wall.facing === 'left' ? PLATE_TONE.wallLeft : PLATE_TONE.wallFront,
            }}
          />
        ))}
        <path
          d={sheetTop}
          fillRule="evenodd"
          strokeWidth={1}
          strokeLinejoin="round"
          style={{ fill: PLATE_TONE.top, stroke: PLATE_TONE.rim }}
        />
        <polygon
          points={points(
            project,
            PLATE_OUTLINE.label.map(([x, y]) => [x, y, 0]),
          )}
          style={{ fill: PLATE_TONE.label }}
        />
        <g style={{ stroke: alpha('paper', 14) }} strokeWidth={1}>
          {grid.map((l) => (
            <line key={`${l.x1},${l.y1},${l.x2},${l.y2}`} {...l} />
          ))}
        </g>
        <polygon
          points={points(
            project,
            PRINTABLE.map(([x, y]) => [x, y, 0]),
          )}
          strokeWidth={1.25}
          strokeLinejoin="round"
          style={{ stroke: alpha('paper', 45) }}
        />
        <polygon
          points={points(
            project,
            MARGIN.map(([x, y]) => [x, y, 0]),
          )}
          strokeWidth={1}
          strokeDasharray="5 6"
          style={{ stroke: alpha('chartreuse', 45) }}
        />
        <polygon points={shadow} style={{ fill: alpha('plum', 55) }} />

        <g strokeWidth={1.2} strokeLinejoin="round">
          {parts.map((part) => (
            <g key={part.top} className={faceTransition} style={{ stroke: face.edge }}>
              <polygon points={part.left} className={faceTransition} style={{ fill: face.left }} />
              <polygon points={part.front} className={faceTransition} style={{ fill: face.front }} />
              <polygon points={part.top} className={faceTransition} style={{ fill: face.top }} />
            </g>
          ))}
        </g>

        <g style={{ stroke: 'var(--color-chartreuse)' }} strokeWidth={1}>
          {dims.map((dim) => (
            <g key={dim.axis}>
              {dim.extensions.map((ext) => {
                const l = segment(project, ext);
                return <line key={`${l.x1},${l.y1}`} {...l} style={{ stroke: alpha('chartreuse', 45) }} />;
              })}
              <line {...segment(project, [dim.from, dim.to])} />
              {dim.ticks.map((tick) => {
                const l = segment(project, tick);
                return <line key={`${l.x1},${l.y1}`} {...l} />;
              })}
            </g>
          ))}
        </g>
      </svg>
      {dims.map((dim) => (
        <span key={dim.axis} className="absolute" style={pct(project(dim.label))}>
          <DimensionLabel value={mm(dim.value)} placement={dim.placement} />
        </span>
      ))}
    </div>
  );
}
