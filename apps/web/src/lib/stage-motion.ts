/*
 * The plate's one orchestrated moment, shared by the 3D scene and the configurator panel so they
 * move together: the model drops and lands, the three dimension lines draw themselves one after
 * another, and the numbers count up while the progress bar runs. Every value here is a pure function
 * of elapsed time, so a reduced-motion visitor simply starts at the end.
 */

/** Cubic Bézier timing (CSS `cubic-bezier()`), solved for x the way browsers do. */
function cubicBezier(x1: number, y1: number, x2: number, y2: number) {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const sampleX = (t: number) => ((ax * t + bx) * t + cx) * t;
  const sampleY = (t: number) => ((ay * t + by) * t + cy) * t;
  const slopeX = (t: number) => (3 * ax * t + 2 * bx) * t + cx;

  function solveX(x: number) {
    let t = x;
    for (let i = 0; i < 8; i++) {
      const error = sampleX(t) - x;
      if (Math.abs(error) < 1e-7) return t;
      const slope = slopeX(t);
      if (Math.abs(slope) < 1e-7) break;
      t -= error / slope;
    }
    let lo = 0;
    let hi = 1;
    t = x;
    while (hi - lo > 1e-7) {
      const value = sampleX(t);
      if (Math.abs(value - x) < 1e-7) break;
      if (x > value) lo = t;
      else hi = t;
      t = (lo + hi) / 2;
    }
    return t;
  }

  return (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : sampleY(solveX(x)));
}

/** `--ease-out` from globals.css: the only motion curve on the site. */
export const easeOut = cubicBezier(0.22, 1, 0.36, 1);

/** The model drops onto the plate. */
export const LAND_MS = 380;
/** The first dimension line starts as the model settles. */
export const MEASURE_DELAY_MS = 260;
/** Width, depth, then height, each this much after the previous. */
export const MEASURE_STAGGER_MS = 90;
/** One line drawing itself while its number counts up. */
export const MEASURE_MS = 520;
/** The whole moment, from the drop to the last number. */
export const MOMENT_MS = MEASURE_DELAY_MS + 2 * MEASURE_STAGGER_MS + MEASURE_MS;
/** The progress bar rests full this long before it clears for slicing. */
export const MOMENT_HOLD_MS = 480;

export interface MomentFrame {
  /** 0 = in the air, 1 = resting on the plate. */
  land: number;
  /** Width (x), depth (y), height (z): how much of each line is drawn and its number counted. */
  measure: [number, number, number];
  /** The progress bar's run across the whole moment. */
  run: number;
}

const FINAL: MomentFrame = { land: 1, measure: [1, 1, 1], run: 1 };

function phase(elapsedMs: number, startMs: number, durationMs: number) {
  return easeOut(Math.min(1, Math.max(0, (elapsedMs - startMs) / durationMs)));
}

/** Where the moment stands `elapsedMs` after a model arrived. */
export function momentAt(elapsedMs: number, reducedMotion: boolean): MomentFrame {
  if (reducedMotion || elapsedMs >= MOMENT_MS) return { ...FINAL, measure: [...FINAL.measure] };
  const axis = (i: number) => phase(elapsedMs, MEASURE_DELAY_MS + i * MEASURE_STAGGER_MS, MEASURE_MS);
  return {
    land: phase(elapsedMs, 0, LAND_MS),
    measure: [axis(0), axis(1), axis(2)],
    run: phase(elapsedMs, 0, MOMENT_MS),
  };
}

/**
 * Whether the moment still has frames to draw `elapsedMs` after the model arrived. A scene that
 * renders on demand (a passive stage) must ask for the next frame while this holds, or the land and
 * measure animation freezes at its first frame; once it is over, the scene goes back to idle.
 */
export function momentRunning(elapsedMs: number): boolean {
  return elapsedMs < MOMENT_MS;
}

/**
 * The idle turntable runs only while the visitor allows motion and the stage is on screen; with it
 * off the canvas renders on demand (prop changes, a drag, a camera fit), never in a loop.
 */
export function sceneMotion({
  reducedMotion,
  visible,
  interactive = true,
}: {
  reducedMotion: boolean;
  visible: boolean;
  /** A passive scene (no visitor turning) never sways, so it never needs a loop. */
  interactive?: boolean;
}): {
  idleSway: boolean;
  frameloop: 'always' | 'demand';
} {
  const idleSway = !reducedMotion && visible && interactive;
  return { idleSway, frameloop: idleSway ? 'always' : 'demand' };
}
