'use client';

import { Bounds, Grid, Line, useBounds } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { type PointerEvent, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import {
  Box3,
  type BufferGeometry,
  CanvasTexture,
  ExtrudeGeometry,
  Float32BufferAttribute,
  type Group,
  Object3D,
  Path,
  Shape,
  ShapeGeometry,
  Vector2,
  Vector3,
} from 'three';
import { cx } from '@/lib/cx.ts';
import type { DemoFilament } from '@/lib/demo-filaments.ts';
import type { DemoMaterial } from '@/lib/demo-quote.ts';
import { disposeModel } from '@/lib/dispose-model.ts';
import { HOME_SAMPLE } from '@/lib/home-sample.ts';
import { type LoadedModel, loadModel } from '@/lib/load-model.ts';
import { slotColor } from '@/lib/model-colors.ts';
import {
  CAMERA_BASIS,
  CAMERA_COS,
  CAMERA_SIN,
  FIT_MARGIN,
  type Frame,
  MARGIN,
  PLATE_CENTER,
  PLATE_MM,
  PLATE_OUTLINE,
  PLATE_THICKNESS_MM,
  PRINTABLE,
  stageFrame,
  type Vec2,
  type Vec3,
} from '@/lib/plate-geometry.ts';
import { easeOut, sceneMotion } from '@/lib/stage-motion.ts';
import { useReducedMotion } from '@/lib/use-motion.ts';
import { DimensionLabels, DimensionOverlay, type LabelSlot } from './dimension-overlay.tsx';
import { ModelMesh } from './model-mesh.tsx';
import { filamentLook, readPalette, type ScenePalette } from './scene-palette.ts';
import type { StageMode } from './stage-frame.tsx';

/** Idle turntable: a slow sway either side of the composed view, not a spin, so labels stay readable. */
const SWAY_RAD = 0.14;
const SWAY_PERIOD_S = 16;
/** Dragging turns the plate this much per pixel, up to ±60° by default; it settles back when let go. */
const DRAG_RAD_PER_PX = 0.006;
const DRAG_MAX_RAD = Math.PI / 3;
/** Camera refits (a taller model, a resize) glide on the site's ease-out. */
const REFIT_S = 0.45;

/** Scene content is authored in slicer mm (x right, y back, z up); this maps it into three's Y-up. */
const SLICER_ROTATION: [number, number, number] = [-Math.PI / 2, 0, 0];
const SLICER_POSITION: [number, number, number] = [-PLATE_CENTER[0], 0, PLATE_CENTER[1]];

const toThree = ([x, y, z]: Vec3) => new Vector3(x, z, -y);

/*
 * Canvas options live outside the component: R3F re-applies camera options whenever it receives a
 * new object, which would undo every fit drei's Bounds makes.
 */
const CAMERA = {
  position: toThree(CAMERA_BASIS.back).multiplyScalar(1500).toArray(),
  zoom: 1,
  near: 1,
  far: 8000,
};
const GL = { antialias: true, alpha: true, powerPreference: 'high-performance' } as const;
const DPR: [number, number] = [1, 2];
const CANVAS_STYLE = { overflow: 'visible', touchAction: 'pan-y' } as const;
const CANVAS_STYLE_PASSIVE = { overflow: 'visible', pointerEvents: 'none' } as const;

/** R3F's wrapper divs re-enable pointer events, so a passive stage must switch them off on the canvas itself. */
export function canvasStyle(interactive: boolean) {
  return interactive ? CANVAS_STYLE : CANVAS_STYLE_PASSIVE;
}
const v2 = ([x, y]: Vec2) => new Vector2(x, y);
const loop = (ring: readonly Vec2[], z: number): [number, number, number][] =>
  [...ring, ring[0] as Vec2].map(([x, y]) => [x, y, z]);

/**
 * A world box whose orthographic projection is exactly `frame`, for drei's Bounds to fit: centred
 * where the frame's centre sits in camera space, as wide and as tall as the frame on screen.
 */
function frameBox(frame: Frame): Box3 {
  const right = toThree(CAMERA_BASIS.right);
  const up = toThree(CAMERA_BASIS.up);
  const center = right.multiplyScalar(frame.u).add(up.multiplyScalar(frame.v));
  const across = frame.halfWidth * Math.SQRT1_2;
  const tall = Math.max(0, (frame.halfHeight - frame.halfWidth * CAMERA_SIN) / CAMERA_COS);
  const half = new Vector3(across, tall, across);
  return new Box3(center.clone().sub(half), center.clone().add(half));
}

/** The sheet as a thin slab: top in the Carbon-Slate PEI tone, walls toned by the way they face. */
function plateGeometry(palette: ScenePalette): BufferGeometry {
  const shape = new Shape(PLATE_OUTLINE.outer.map(v2));
  shape.holes = PLATE_OUTLINE.holes.map((hole) => new Path(hole.map(v2)));
  const geometry = new ExtrudeGeometry(shape, {
    depth: PLATE_THICKNESS_MM,
    bevelEnabled: false,
    curveSegments: 1,
  });
  geometry.translate(0, 0, -PLATE_THICKNESS_MM);
  const normal = geometry.getAttribute('normal');
  const colors = new Float32Array(normal.count * 3);
  for (let i = 0; i < normal.count; i++) {
    const nx = normal.getX(i);
    const ny = normal.getY(i);
    const nz = normal.getZ(i);
    const tone = Math.abs(nz) > 0.5 ? palette.plateTop : nx < ny ? palette.wallLeft : palette.wallFront;
    colors.set([tone.r, tone.g, tone.b], i * 3);
  }
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  return geometry;
}

/** Canvas pixels for the bed shadow's texture. */
const SHADOW_PX = 512;

/** The soft shadow under the bed (Saf's tuning): sizes in mm, opacity over the shadow token. */
const BED_SHADOW = { opacity: 0.5, blurMm: 31, scale: 1.02, offsetX: 1, offsetY: -9, gapMm: 5.5 } as const;

/**
 * A white, transparent-edged texture holding the bed's footprint, feathered by `blurMm`, on a
 * square `spanMm` wide. Drawn off-canvas with its shadow cast back in, so the edge is a true blur.
 */
function bedShadowTexture(spanMm: number, footprintMm: number, blurMm: number): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SHADOW_PX;
  const ctx = canvas.getContext('2d');
  const px = SHADOW_PX / spanMm;
  if (ctx) {
    const size = footprintMm * px;
    const at = (SHADOW_PX - size) / 2;
    ctx.shadowColor = 'white';
    ctx.shadowBlur = blurMm * px;
    ctx.shadowOffsetX = SHADOW_PX * 2;
    ctx.fillStyle = 'white';
    ctx.beginPath();
    ctx.roundRect(at - SHADOW_PX * 2, at, size, size, 6 * px);
    ctx.fill();
  }
  return new CanvasTexture(canvas);
}

/** A soft shadow on an invisible floor under the bed, so the sheet reads as lifted off the page. */
function BedShadow({ palette }: { palette: ScenePalette }) {
  const footprint = PLATE_MM * BED_SHADOW.scale;
  const span = footprint + BED_SHADOW.blurMm * 4;
  const texture = useMemo(() => bedShadowTexture(span, footprint, BED_SHADOW.blurMm), [span, footprint]);
  useEffect(() => () => texture.dispose(), [texture]);
  return (
    <mesh
      position={[
        PLATE_CENTER[0] + BED_SHADOW.offsetX,
        PLATE_CENTER[1] + BED_SHADOW.offsetY,
        -PLATE_THICKNESS_MM - BED_SHADOW.gapMm,
      ]}
      renderOrder={-1}
    >
      <planeGeometry args={[span, span]} />
      <meshBasicMaterial
        color={palette.shadow}
        map={texture}
        transparent
        opacity={BED_SHADOW.opacity}
        depthWrite={false}
      />
    </mesh>
  );
}

function Plate({ palette }: { palette: ScenePalette }) {
  const dpr = useThree((s) => s.viewport.dpr);
  const slab = useMemo(() => plateGeometry(palette), [palette]);
  const label = useMemo(() => new ShapeGeometry(new Shape(PLATE_OUTLINE.label.map(v2))), []);
  useEffect(
    () => () => {
      slab.dispose();
      label.dispose();
    },
    [slab, label],
  );

  return (
    <group>
      <mesh geometry={slab}>
        <meshBasicMaterial vertexColors />
      </mesh>
      <mesh geometry={label} position={[0, 0, 0.01]}>
        <meshBasicMaterial color={palette.label} />
      </mesh>
      <Grid
        args={[PLATE_MM, PLATE_MM]}
        position={[PLATE_CENTER[0], PLATE_CENTER[1], 0.03]}
        rotation={[Math.PI / 2, 0, 0]}
        cellSize={32}
        cellThickness={dpr}
        cellColor={palette.grid}
        sectionThickness={0}
        sectionColor={palette.grid}
        fadeDistance={1e6}
        fadeStrength={1}
        renderOrder={1}
      />
      <mesh position={[PLATE_CENTER[0], PLATE_CENTER[1], 0.06]} receiveShadow renderOrder={2}>
        <planeGeometry args={[PLATE_MM, PLATE_MM]} />
        <shadowMaterial color={palette.shadow} opacity={0.42} transparent depthWrite={false} />
      </mesh>
      {[PLATE_OUTLINE.outer, ...PLATE_OUTLINE.holes].map((ring) => (
        <Line
          key={String(ring[0])}
          points={loop(ring, 0.02)}
          color={palette.rim}
          lineWidth={1}
          transparent
          opacity={0.22}
          depthWrite={false}
          renderOrder={3}
        />
      ))}
      <Line
        points={loop(PRINTABLE, 0.1)}
        color={palette.printable}
        lineWidth={1.2}
        transparent
        opacity={0.35}
        depthWrite={false}
        renderOrder={3}
      />
      <Line
        points={loop(MARGIN, 0.1)}
        color={palette.margin}
        lineWidth={1}
        dashed
        dashSize={2.6}
        gapSize={3.1}
        transparent
        opacity={0.55}
        depthWrite={false}
        renderOrder={3}
      />
    </group>
  );
}

function Lights({ palette, stageMode }: { palette: ScenePalette; stageMode: StageMode }) {
  const [target] = useState(() => new Object3D());
  const isDark = stageMode === 'dark';
  return (
    <>
      <primitive object={target} position={[PLATE_CENTER[0], PLATE_CENTER[1], 0]} />
      <ambientLight color={palette.light} intensity={isDark ? 2.1 : 1.95} />
      <directionalLight
        color={palette.light}
        intensity={isDark ? 2.75 : 2.6}
        position={[PLATE_CENTER[0] - 116, PLATE_CENTER[1] - 220, 312]}
        target={target}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-radius={7}
        shadow-bias={-0.0004}
        shadow-normalBias={0.3}
        shadow-camera-left={-190}
        shadow-camera-right={190}
        shadow-camera-top={190}
        shadow-camera-bottom={-190}
        shadow-camera-near={1}
        shadow-camera-far={1200}
      />
      {isDark && (
        <directionalLight
          color={palette.margin}
          intensity={0.45}
          position={[PLATE_CENTER[0] + 180, PLATE_CENTER[1] + 180, 220]}
          target={target}
        />
      )}
    </>
  );
}

/** Fits the camera to the stage frame whenever it or the canvas size changes; reports the first fit. */
function Framing({ frame, onFramed }: { frame: Frame; onFramed?: (() => void) | undefined }) {
  const bounds = useBounds();
  const width = useThree((s) => s.size.width);
  const height = useThree((s) => s.size.height);
  const invalidate = useThree((s) => s.invalidate);
  const settling = useRef(0);

  // A passive effect: it runs after Bounds' own first layout pass, which would reset this fit.
  useEffect(() => {
    if (!width || !height) return;
    bounds.refresh(frameBox(frame)).reset().fit().clip();
    settling.current = 4;
    invalidate();
  }, [bounds, frame, width, height, invalidate]);

  useFrame(() => {
    if (settling.current <= 0) return;
    settling.current -= 1;
    if (settling.current === 0) onFramed?.();
    else invalidate();
  });

  return null;
}

interface TurnState {
  offset: number;
  dragging: boolean;
  fromX: number;
  fromOffset: number;
}

/** Turns the plate about its centre: the idle sway plus whatever the visitor's drag adds. */
function Turntable({
  idleSway,
  settleDrag,
  turn,
  children,
}: {
  idleSway: boolean;
  settleDrag: boolean;
  turn: { current: TurnState };
  children: ReactNode;
}) {
  const group = useRef<Group>(null);
  const swayTime = useRef(0);

  useFrame((state, delta) => {
    if (idleSway) swayTime.current += Math.min(delta, 0.1);
    const t = turn.current;
    if (!t.dragging && settleDrag && t.offset !== 0) {
      t.offset *= Math.exp(-Math.min(delta, 0.1) * 5);
      if (Math.abs(t.offset) < 1e-4) t.offset = 0;
      state.invalidate();
    }
    const sway = SWAY_RAD * Math.sin((swayTime.current / SWAY_PERIOD_S) * Math.PI * 2);
    if (group.current) group.current.rotation.y = sway + t.offset;
  });

  return <group ref={group}>{children}</group>;
}

/** The homepage sample, read from public/ with the same loader a visitor's file goes through. */
function useSample(): LoadedModel | undefined {
  const [sample, setSample] = useState<LoadedModel>();
  useEffect(() => {
    let alive = true;
    let loaded: LoadedModel | undefined;
    fetch(HOME_SAMPLE.url)
      .then((response) => response.arrayBuffer())
      .then((bytes) => loadModel(new File([bytes], HOME_SAMPLE.name)))
      .then((model) => {
        if (alive) {
          loaded = model;
          setSample(model);
        } else disposeModel(model);
      })
      .catch(() => {
        // Without the sample the SVG plate simply stays.
      });
    return () => {
      alive = false;
      if (loaded) disposeModel(loaded);
    };
  }, []);
  return sample;
}

/** Whether the stage is on screen and the tab visible: no sway, no frames otherwise. */
function useOnScreen(target: { current: Element | null }): boolean {
  const [inView, setInView] = useState(true);
  const [pageVisible, setPageVisible] = useState(true);
  useEffect(() => {
    const node = target.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => setInView(entry?.isIntersecting ?? true));
    observer.observe(node);
    const onVisibility = () => setPageVisible(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [target]);
  return inView && pageVisible;
}

export interface PlateSceneProps {
  material: DemoMaterial;
  /** Colour id per AMS slot of the model on the plate. */
  slots: readonly string[];
  /** Slot a single-colour material prints in (the model's dominant one). */
  primary?: number;
  /** The visitor's model; the sample until there is one. */
  model?: LoadedModel | undefined;
  /** One colour for every part, instead of the slots' colours. */
  filament?: DemoFilament | undefined;
  /** Per-slot resolved filaments when the caller resolves colours from catalog stock. */
  slotFilaments?: readonly DemoFilament[] | undefined;
  stageMode?: StageMode;
  /** A colour list is open over the plate: keep the plate still under it. */
  holdSway?: boolean;
  /** Whether the visitor can turn the plate (default). Off: no pointer handlers, no idle sway, the page owns every touch. */
  interactive?: boolean;
  /** Furthest the plate turns either way, in radians (default ±60°). Infinity turns freely all the way round. */
  turnLimitRad?: number;
  /** Locale number format for the dimension labels (they render outside next-intl's tree). */
  formatMm: (mm: number) => string;
  /** The first framed frame with a model on the plate has been drawn. */
  onReady: () => void;
  /** The WebGL context was lost: fall back to the SVG plate. */
  onFail: () => void;
}

/**
 * The 3D P1S plate: Bambu smooth Carbon-Slate PEI sheet, 32 mm grid and dashed 6 mm Glacier Blue
 * margin, the model in its filament with Glacier Blue dimension lines, transparent canvas over the
 * CSS studio backdrop, and a slow idle sway.
 */
export function PlateScene({
  material,
  slots,
  primary = 0,
  model,
  filament,
  slotFilaments,
  stageMode = 'light',
  holdSway = false,
  interactive = true,
  turnLimitRad = DRAG_MAX_RAD,
  formatMm,
  onReady,
  onFail,
}: PlateSceneProps) {
  const [palette] = useState(readPalette);
  const sample = useSample();
  const current = model ?? sample;
  const reducedMotion = useReducedMotion();
  const host = useRef<HTMLDivElement>(null);
  const onScreen = useOnScreen(host);
  const { idleSway, frameloop } = sceneMotion({ reducedMotion, visible: onScreen, interactive });
  const [framedOnce, setFramedOnce] = useState(false);
  const turn = useRef<TurnState>({ offset: 0, dragging: false, fromX: 0, fromOffset: 0 });
  const invalidate = useRef<(() => void) | undefined>(undefined);

  const sizeKey = current?.sizeMm.join('×');
  // biome-ignore lint/correctness/useExhaustiveDependencies: the frame follows the size, not the object.
  const frame = useMemo(() => stageFrame(current?.sizeMm), [sizeKey]);

  function handleFramed() {
    if (framedOnce) return;
    setFramedOnce(true);
    onReady();
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    turn.current = { ...turn.current, dragging: true, fromX: event.clientX, fromOffset: turn.current.offset };
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const t = turn.current;
    if (!t.dragging) return;
    const next = t.fromOffset + (event.clientX - t.fromX) * DRAG_RAD_PER_PX;
    t.offset = Math.max(-turnLimitRad, Math.min(turnLimitRad, next));
    invalidate.current?.();
  }

  function onPointerEnd() {
    turn.current.dragging = false;
    invalidate.current?.();
  }

  const userModel = model !== undefined;
  const labelSlots = useRef<LabelSlot[]>([]);
  // Each part in its slot's filament; recolouring is live, the geometry is never re-read.
  const parts = current?.parts.map((part) => ({
    geometry: part.geometry,
    look: filamentLook(
      palette,
      material,
      slotFilaments?.[part.slot] ?? filament ?? slotColor(material, slots, part.slot, primary),
    ),
  }));
  const values = current ? (current.sizeMm.map((n) => formatMm(n)) as [string, string, string]) : undefined;

  return (
    <div
      ref={host}
      className={cx(
        'relative size-full select-none',
        interactive ? 'cursor-grab touch-pan-y active:cursor-grabbing' : 'pointer-events-none',
      )}
      {...(interactive
        ? {
            onPointerDown,
            onPointerMove,
            onPointerUp: onPointerEnd,
            onPointerCancel: onPointerEnd,
          }
        : {})}
    >
      <Canvas
        orthographic
        flat
        dpr={DPR}
        frameloop={frameloop}
        shadows="percentage"
        gl={GL}
        camera={CAMERA}
        style={canvasStyle(interactive)}
        onCreated={(state) => {
          // The light turns with the plate, so the shadow only changes while a model lands.
          state.gl.shadowMap.autoUpdate = false;
          state.gl.shadowMap.needsUpdate = true;
          invalidate.current = state.invalidate;
          state.gl.domElement.addEventListener('webglcontextlost', (event) => {
            event.preventDefault();
            onFail();
          });
        }}
      >
        <Bounds
          margin={FIT_MARGIN}
          maxDuration={framedOnce && !reducedMotion ? REFIT_S : 1e-4}
          interpolateFunc={easeOut}
        >
          <Framing frame={frame} onFramed={current ? handleFramed : undefined} />
          <Turntable
            idleSway={idleSway && !holdSway}
            settleDrag={!reducedMotion && Number.isFinite(turnLimitRad)}
            turn={turn}
          >
            <group rotation={SLICER_ROTATION} position={SLICER_POSITION}>
              <BedShadow palette={palette} />
              <Lights palette={palette} stageMode={stageMode} />
              <Plate palette={palette} />
              {current && parts && (
                <group key={current.geometry.uuid}>
                  <ModelMesh
                    parts={parts}
                    heightMm={current.sizeMm[2]}
                    instant={!userModel || reducedMotion}
                    reducedMotion={reducedMotion}
                  />
                  <DimensionOverlay
                    sizeMm={current.sizeMm}
                    color={palette.dimension}
                    values={values ?? ['', '', '']}
                    slots={labelSlots}
                    instant={!userModel || reducedMotion}
                  />
                </group>
              )}
            </group>
          </Turntable>
        </Bounds>
      </Canvas>
      {current && values && (
        <DimensionLabels
          key={current.geometry.uuid}
          sizeMm={current.sizeMm}
          values={values}
          slots={labelSlots}
          stageMode={stageMode}
        />
      )}
    </div>
  );
}
