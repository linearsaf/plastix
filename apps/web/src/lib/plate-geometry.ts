/*
 * The Bambu Lab P1S plate and the stage camera, as pure numbers shared by the 3D scene and the SVG
 * fallback so both draw the same plate from the same angle and frame it the same way.
 *
 * Coordinates are slicer millimetres: x to the right, y to the back (0 = front edge of the printable
 * square), z up. The camera looks from the front-left, as Bambu Studio's default view does: the
 * front-left corner of the plate is nearest, the handle tab sits on the back edge (upper left on
 * screen) and the notched label strip on the front edge, right side.
 */

export type Vec2 = readonly [x: number, y: number];
export type Vec3 = readonly [x: number, y: number, z: number];

/** Printable square. */
export const PLATE_MM = 256;
export const PLATE_CENTER: Vec3 = [PLATE_MM / 2, PLATE_MM / 2, 0];
export const MARGIN_MM = 6;
export const GRID_MM = 32;
/** The spring-steel sheet: thin, its gold steel edge showing as a fine line (Saf's tuning). */
export const PLATE_THICKNESS_MM = 0.6;

/** The spring-steel sheet overhangs the printable square slightly, with rounded corners. */
const SHEET_LO = -2;
const SHEET_HI = PLATE_MM + 2;
const SHEET_RADIUS = 6;
/** Handle tab on the back edge, centred: wide at the base, chamfered to a narrower top. */
const TAB = { baseX0: 92, baseX1: 164, topX0: 100, topX1: 156, depth: 8 } as const;
/** Label strip along the front edge, right side, starting with a chamfer. */
const STRIP = { chamferX0: 70, chamferX1: 79, depth: 9 } as const;

function arc(cx: number, cy: number, r: number, from: number, to: number, steps = 6): Vec2[] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const a = ((from + ((to - from) * i) / steps) * Math.PI) / 180;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as const;
  });
}

function roundedSlot(x0: number, x1: number, y0: number, y1: number): Vec2[] {
  const r = (y1 - y0) / 2;
  return [...arc(x1 - r, y0 + r, r, -90, 90, 4), ...arc(x0 + r, y0 + r, r, 90, 270, 4)];
}

export interface PlateOutline {
  /** Sheet silhouette, counter-clockwise seen from above. */
  outer: Vec2[];
  /** Through-holes: the tab's grip slot and the two locating notches in the strip. */
  holes: Vec2[][];
  /** The printed label area on the strip (a lighter patch, not a hole). */
  label: Vec2[];
}

const lo = SHEET_LO;
const hi = SHEET_HI;
const r = SHEET_RADIUS;
const stripY = lo - STRIP.depth;

export const PLATE_OUTLINE: PlateOutline = {
  outer: [
    [lo + r, lo],
    [STRIP.chamferX0, lo],
    [STRIP.chamferX1, stripY],
    ...arc(hi - r, stripY + r, r, -90, 0),
    ...arc(hi - r, hi - r, r, 0, 90),
    [TAB.baseX1, hi],
    [TAB.topX1, hi + TAB.depth],
    [TAB.topX0, hi + TAB.depth],
    [TAB.baseX0, hi],
    ...arc(lo + r, hi - r, r, 90, 180),
    ...arc(lo + r, lo + r, r, 180, 270).slice(0, -1),
  ],
  holes: [
    roundedSlot(106, 150, hi + 2, hi + 5),
    [
      [224, lo],
      [224, lo - 6],
      [234, lo - 6],
      [234, lo],
    ],
    [
      [236, lo],
      [242, lo - 6],
      [250, lo - 6],
      [244, lo],
    ],
  ],
  label: [
    [84, lo - 1.5],
    [84, lo - 7.5],
    [200, lo - 7.5],
    [200, lo - 1.5],
  ],
};

/** The printable square, counter-clockwise. */
export const PRINTABLE: Vec2[] = [
  [0, 0],
  [PLATE_MM, 0],
  [PLATE_MM, PLATE_MM],
  [0, PLATE_MM],
];

/** The 6 mm margin inside the printable square. */
export const MARGIN: Vec2[] = [
  [MARGIN_MM, MARGIN_MM],
  [PLATE_MM - MARGIN_MM, MARGIN_MM],
  [PLATE_MM - MARGIN_MM, PLATE_MM - MARGIN_MM],
  [MARGIN_MM, PLATE_MM - MARGIN_MM],
];

/** Grid line offsets inside the printable square (32, 64, … 224). */
export const GRID_LINES = Array.from({ length: PLATE_MM / GRID_MM - 1 }, (_, i) => (i + 1) * GRID_MM);

/*
 * Camera: orthographic, from the front-left at 45° azimuth, elevation asin(5/9) ≈ 33.7° (the angle
 * of the locked sketch). Camera space: u to the right on screen, v up on screen, both in mm.
 */
export const CAMERA_SIN = 5 / 9;
export const CAMERA_COS = Math.sqrt(1 - CAMERA_SIN ** 2);
const SQRT1_2 = Math.SQRT1_2;

/** A plate point in camera space, relative to the plate centre. */
export function toCamera([x, y, z]: Vec3): [u: number, v: number] {
  const dx = x - PLATE_CENTER[0];
  const dy = y - PLATE_CENTER[1];
  return [(dx - dy) * SQRT1_2, (dx + dy) * SQRT1_2 * CAMERA_SIN + z * CAMERA_COS];
}

/** Unit vectors of the camera in slicer space: toward the camera, screen right, screen up. */
export const CAMERA_BASIS = {
  back: [-CAMERA_COS * SQRT1_2, -CAMERA_COS * SQRT1_2, CAMERA_SIN] as Vec3,
  right: [SQRT1_2, -SQRT1_2, 0] as Vec3,
  up: [CAMERA_SIN * SQRT1_2, CAMERA_SIN * SQRT1_2, CAMERA_COS] as Vec3,
};

export interface Frame {
  /** Centre of the framed content in camera space. */
  u: number;
  v: number;
  halfWidth: number;
  halfHeight: number;
}

/** The camera-space box around a set of points. */
export function frameOf(points: readonly Vec3[]): Frame {
  let u0 = Number.POSITIVE_INFINITY;
  let u1 = Number.NEGATIVE_INFINITY;
  let v0 = Number.POSITIVE_INFINITY;
  let v1 = Number.NEGATIVE_INFINITY;
  for (const p of points) {
    const [u, v] = toCamera(p);
    u0 = Math.min(u0, u);
    u1 = Math.max(u1, u);
    v0 = Math.min(v0, v);
    v1 = Math.max(v1, v);
  }
  return { u: (u0 + u1) / 2, v: (v0 + v1) / 2, halfWidth: (u1 - u0) / 2, halfHeight: (v1 - v0) / 2 };
}

/** Top and bottom rim of the sheet: what the plate contributes to the frame. */
export const PLATE_FRAME_POINTS: Vec3[] = PLATE_OUTLINE.outer.flatMap(([x, y]) => [
  [x, y, 0] as const,
  [x, y, -PLATE_THICKNESS_MM] as const,
]);

/** A model's bounding box, centred on the plate and resting on it. */
export function modelBox([sx, sy, sz]: Vec3): { min: Vec3; max: Vec3 } {
  const [cx, cy] = PLATE_CENTER;
  return { min: [cx - sx / 2, cy - sy / 2, 0], max: [cx + sx / 2, cy + sy / 2, sz] };
}

export function boxCorners({ min, max }: { min: Vec3; max: Vec3 }): Vec3[] {
  const corners: Vec3[] = [];
  for (const x of [min[0], max[0]]) {
    for (const y of [min[1], max[1]]) {
      for (const z of [min[2], max[2]]) corners.push([x, y, z]);
    }
  }
  return corners;
}

/** Saf's framing on top of the fit: 17 % closer, and the view lowered 29 mm so the plate sits higher. */
export const STAGE_ZOOM = 1.17;
export const STAGE_PAN_V_MM = -29;

/** What the stage frames: the whole sheet plus the model's box (with room for its labels). */
export function stageFrame(sizeMm?: Vec3): Frame {
  const fit = frameOf(sizeMm ? [...PLATE_FRAME_POINTS, ...boxCorners(modelBox(sizeMm))] : PLATE_FRAME_POINTS);
  return {
    u: fit.u,
    v: fit.v + STAGE_PAN_V_MM,
    halfWidth: fit.halfWidth / STAGE_ZOOM,
    halfHeight: fit.halfHeight / STAGE_ZOOM,
  };
}

export type Axis = 0 | 1 | 2;
type Segment = readonly [Vec3, Vec3];

export interface Dimension {
  axis: Axis;
  /** The measured length in mm. */
  value: number;
  /** The dimension line, drawn from `from` toward `to`. */
  from: Vec3;
  to: Vec3;
  /** End ticks across the line. */
  ticks: [Segment, Segment];
  /** Faint lines from the model's box out to the dimension line. */
  extensions: [Segment, Segment];
  /** The line's midpoint: the number is placed beside it, on the side away from the model. */
  label: Vec3;
  placement: LabelPlacement;
}

/** Which side of its anchor a number sits on, in screen space, so it never crosses its line. */
export type LabelPlacement = 'below-right' | 'below-left' | 'right';

/**
 * Chartreuse dimension lines around a model's box, drafted for the front-left view: width along the
 * front edge, depth along the left edge, height at the front-right corner, right of the silhouette,
 * so no line ever runs behind the model.
 */
export function dimensions(sizeMm: Vec3): [Dimension, Dimension, Dimension] {
  const { min, max } = modelBox(sizeMm);
  const [x0, y0] = min;
  const [x1, y1, h] = max;
  const off = Math.min(16, Math.max(8, 0.14 * Math.max(sizeMm[0], sizeMm[1])));
  const tick = 4;
  const gap = 2;
  const out = off + 3;
  const k = off * SQRT1_2;
  const [rx, ry] = CAMERA_BASIS.right;
  const hx = x1 + k;
  const hy = y0 - k;

  return [
    {
      axis: 0,
      value: sizeMm[0],
      from: [x0, y0 - off, 0],
      to: [x1, y0 - off, 0],
      ticks: [
        [
          [x0, y0 - off - tick, 0],
          [x0, y0 - off + tick, 0],
        ],
        [
          [x1, y0 - off - tick, 0],
          [x1, y0 - off + tick, 0],
        ],
      ],
      extensions: [
        [
          [x0, y0 - gap, 0],
          [x0, y0 - out, 0],
        ],
        [
          [x1, y0 - gap, 0],
          [x1, y0 - out, 0],
        ],
      ],
      label: [(x0 + x1) / 2, y0 - off, 0],
      placement: 'below-right',
    },
    {
      axis: 1,
      value: sizeMm[1],
      from: [x0 - off, y0, 0],
      to: [x0 - off, y1, 0],
      ticks: [
        [
          [x0 - off - tick, y0, 0],
          [x0 - off + tick, y0, 0],
        ],
        [
          [x0 - off - tick, y1, 0],
          [x0 - off + tick, y1, 0],
        ],
      ],
      extensions: [
        [
          [x0 - gap, y0, 0],
          [x0 - out, y0, 0],
        ],
        [
          [x0 - gap, y1, 0],
          [x0 - out, y1, 0],
        ],
      ],
      label: [x0 - off, (y0 + y1) / 2, 0],
      placement: 'below-left',
    },
    {
      axis: 2,
      value: sizeMm[2],
      from: [hx, hy, 0],
      to: [hx, hy, h],
      ticks: [
        [
          [hx - rx * tick, hy - ry * tick, 0],
          [hx + rx * tick, hy + ry * tick, 0],
        ],
        [
          [hx - rx * tick, hy - ry * tick, h],
          [hx + rx * tick, hy + ry * tick, h],
        ],
      ],
      extensions: [
        [
          [x1 + rx * gap, y0 + ry * gap, 0],
          [hx + rx * 3, hy + ry * 3, 0],
        ],
        [
          [x1 + rx * gap, y0 + ry * gap, h],
          [hx + rx * 3, hy + ry * 3, h],
        ],
      ],
      label: [hx, hy, h / 2],
      placement: 'right',
    },
  ];
}

/** Content fills 90 % of the limiting side, as in the sketch. */
export const FIT_MARGIN = 1 / 0.9;

/** Pixels per millimetre to fit `frame` in a `width` × `height` view. */
export function fitScale(frame: Frame, width: number, height: number): number {
  return Math.min(width / (2 * frame.halfWidth), height / (2 * frame.halfHeight)) / FIT_MARGIN;
}

/** Plate points → pixels in a `width` × `height` view framed like the stage (what the SVG plate draws). */
export function viewProjector(sizeMm: Vec3 | undefined, width: number, height: number) {
  const frame = stageFrame(sizeMm);
  const scale = fitScale(frame, width, height);
  return (p: Vec3): [x: number, y: number] => {
    const [u, v] = toCamera(p);
    return [width / 2 + (u - frame.u) * scale, height / 2 - (v - frame.v) * scale];
  };
}

/*
 * The AMS slot chips sit where Bambu Studio puts them: on the bed just in front of the plate's
 * front edge, their row ending near the front-right corner, laid flat in the plate's perspective.
 */

/** Right end of the chip row: in front of the label strip, short of the corner; the row grows left. */
export const SLOT_ROW_END: Vec3 = [226, stripY - 4, 0];

/**
 * A CSS `matrix()` that lays screen-sized content flat on the bed: its x along the plate's +x,
 * its y toward the viewer (−y), both given as screen-pixel vectors. Normalised to an average scale
 * of 1, so the chips keep their pixel size (and touch targets) whatever the plate's zoom.
 */
export function groundMatrix(along: readonly [number, number], out: readonly [number, number]): string {
  const scale = (Math.hypot(...along) + Math.hypot(...out)) / 2 || 1;
  const f = (n: number) => (n / scale).toFixed(4);
  return `matrix(${f(along[0])}, ${f(along[1])}, ${f(out[0])}, ${f(out[1])}, 0, 0)`;
}

/** The bed's screen directions at rest (no turn): the fallback plate's perspective. */
export function restingGround(): { along: [number, number]; out: [number, number] } {
  const [u0, v0] = toCamera([0, 0, 0]);
  const [ux, vx] = toCamera([1, 0, 0]);
  const [uy, vy] = toCamera([0, -1, 0]);
  return { along: [ux - u0, -(vx - v0)], out: [uy - u0, -(vy - v0)] };
}
