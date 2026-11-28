'use client';

import { Bounds, Grid, Line, useBounds } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { type PointerEvent, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import {
  Box3,
  type BufferGeometry,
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
import type { DemoFilament } from '@/lib/demo-filaments.ts';
import type { DemoMaterial } from '@/lib/demo-quote.ts';
import { disposeModel } from '@/lib/dispose-model.ts';
import { type LoadedModel, loadModel } from '@/lib/load-model.ts';
import { slotColor } from '@/lib/model-colors.ts';
import {
  CAMERA_BASIS,
  CAMERA_COS,
  CAMERA_SIN,
  FIT_MARGIN,
  type Frame,
  groundMatrix,
  MARGIN,
  PLATE_CENTER,
  PLATE_MM,
  PLATE_OUTLINE,
  PLATE_THICKNESS_MM,
  PRINTABLE,
  SLOT_ROW_END,
  stageFrame,
  type Vec2,
  type Vec3,
} from '@/lib/plate-geometry.ts';
import { easeOut, sceneMotion } from '@/lib/stage-motion.ts';
import { useReducedMotion } from '@/lib/use-motion.ts';
import { DimensionLabels, DimensionOverlay, type LabelSlot } from './dimension-overlay.tsx';
import { ModelMesh } from './model-mesh.tsx';
import { filamentLook, readPalette, type ScenePalette } from './scene-palette.ts';

const SAMPLE_URL = '/samples/stand-hp-meja.stl';
const SAMPLE_NAME = 'stand-hp-meja.stl';

/** Idle turntable: a slow sway either side of the composed view, not a spin, so labels stay readable. */
const SWAY_RAD = 0.14;
const SWAY_PERIOD_S = 16;
/** Dragging turns the plate this much per pixel, up to ±60°; it settles back when let go. */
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

/** The sheet as a 4 mm slab: top in the plate tone, walls toned by the way they face, as in the SVG. */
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
          opacity={0.3}
          depthWrite={false}
          renderOrder={3}
        />
      ))}
      <Line
        points={loop(PRINTABLE, 0.1)}
        color={palette.printable}
        lineWidth={1.25}
        transparent
        opacity={0.45}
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
        opacity={0.45}
        depthWrite={false}
        renderOrder={3}
      />
    </group>
  );
}

function Lights({ palette }: { palette: ScenePalette }) {
  const [target] = useState(() => new Object3D());
  return (
    <>
      <primitive object={target} position={[PLATE_CENTER[0], PLATE_CENTER[1], 0]} />
      {/*
        Paper-white ambient plus one key light from the camera's side, balanced so the model's top,
        front and left faces step down roughly 1 : 0.85 : 0.7, the three tones of the SVG plate.
      */}
      <ambientLight color={palette.light} intensity={1.95} />
      <directionalLight
        color={palette.light}
        intensity={2.6}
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
    // Bounds lands the camera on its second frame; report once a framed frame has been drawn.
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

const rowOrigin = new Vector3();
const rowAlong = new Vector3();
const rowOut = new Vector3();

/**
 * Keeps the DOM row of AMS slot chips lying on the bed in front of the plate's front edge: every
 * frame it projects the row's anchor and the bed's two directions through the camera, so the row
 * turns with the sway and the visitor's drag, and follows every refit and resize.
 */
function SlotRowAnchor({ row, live }: { row: { current: HTMLElement | null }; live: boolean }) {
  const anchor = useRef<Object3D>(null);
  const invalidate = useThree((s) => s.invalidate);
  const last = useRef('');

  useEffect(() => {
    last.current = '';
    if (live) invalidate();
  }, [live, invalidate]);

  useFrame(({ camera, size }) => {
    const element = row.current;
    const point = anchor.current;
    if (!live || !element || !point) return;
    point.updateWorldMatrix(true, false);
    const toScreen = (v: Vector3): [number, number] => {
      v.applyMatrix4(point.matrixWorld).project(camera);
      return [((v.x + 1) / 2) * size.width, ((1 - v.y) / 2) * size.height];
    };
    const [x, y] = toScreen(rowOrigin.set(0, 0, 0));
    const [ax, ay] = toScreen(rowAlong.set(10, 0, 0));
    const [ox, oy] = toScreen(rowOut.set(0, -10, 0));
    const transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) ${groundMatrix([ax - x, ay - y], [ox - x, oy - y])}`;
    if (transform === last.current) return;
    last.current = transform;
    element.style.left = '0px';
    element.style.top = '0px';
    element.style.transform = transform;
  });

  return <object3D ref={anchor} position={[SLOT_ROW_END[0], SLOT_ROW_END[1], SLOT_ROW_END[2]]} />;
}

/** The sample stand, read from public/ with the same loader a visitor's file goes through. */
function useSample(): LoadedModel | undefined {
  const [sample, setSample] = useState<LoadedModel>();
  useEffect(() => {
    let alive = true;
    let loaded: LoadedModel | undefined;
    fetch(SAMPLE_URL)
      .then((response) => response.arrayBuffer())
      .then((bytes) => loadModel(new File([bytes], SAMPLE_NAME)))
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
  /** The DOM row of slot chips: the scene lays it on the bed while `chipsLive`. */
  chipRow?: { current: HTMLElement | null } | undefined;
  /** The canvas is the visible stage, so the chips follow it (the SVG plate places them otherwise). */
  chipsLive?: boolean;
  /** A colour list is open over the plate: keep the plate still under it. */
  holdSway?: boolean;
  /** Locale number format for the dimension labels (they render outside next-intl's tree). */
  formatMm: (mm: number) => string;
  /** The first framed frame with a model on the plate has been drawn. */
  onReady: () => void;
  /** The WebGL context was lost: fall back to the SVG plate. */
  onFail: () => void;
}

/**
 * The 3D P1S plate: Bambu smooth PEI sheet (tab, label strip, notches), 32 mm grid and dashed 6 mm
 * margin, the model in its filament with chartreuse dimension lines, an orthographic camera from
 * the front-left fitted by drei Bounds, and a slow idle sway. All colours come from the tokens.
 */
export function PlateScene({
  material,
  slots,
  primary = 0,
  model,
  filament,
  chipRow,
  chipsLive = false,
  holdSway = false,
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
  const { idleSway, frameloop } = sceneMotion({ reducedMotion, visible: onScreen });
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
    t.offset = Math.max(-DRAG_MAX_RAD, Math.min(DRAG_MAX_RAD, next));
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
    look: filamentLook(palette, material, filament ?? slotColor(material, slots, part.slot, primary)),
  }));
  const values = current ? (current.sizeMm.map((n) => formatMm(n)) as [string, string, string]) : undefined;

  return (
    <div
      ref={host}
      className="relative size-full cursor-grab touch-pan-y select-none active:cursor-grabbing"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
    >
      <Canvas
        orthographic
        flat
        dpr={DPR}
        frameloop={frameloop}
        shadows="percentage"
        gl={GL}
        camera={CAMERA}
        style={CANVAS_STYLE}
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
          <Turntable idleSway={idleSway && !holdSway} settleDrag={!reducedMotion} turn={turn}>
            <group rotation={SLICER_ROTATION} position={SLICER_POSITION}>
              <Lights palette={palette} />
              <Plate palette={palette} />
              {chipRow && <SlotRowAnchor row={chipRow} live={chipsLive} />}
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
        />
      )}
    </div>
  );
}
