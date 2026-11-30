'use client';

import { Line } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import { type Color, type Group, type Object3D, Vector3 } from 'three';
import { type Dimension, dimensions, type Vec3 } from '@/lib/plate-geometry.ts';
import { momentAt, momentRunning } from '@/lib/stage-motion.ts';
import { DimensionLabel } from './dimension-label.tsx';
import { useSceneMoment } from './scene-moment.ts';
import type { StageMode } from './stage-frame.tsx';

/** Lines sit just above the plate so they never fight its surface. */
const LIFT_MM = 0.15;
const EXTENSION_OPACITY = 0.45;

const lift = ([x, y, z]: Vec3): [number, number, number] => [x, y, z + LIFT_MM];
const minus = (a: Vec3, b: Vec3): [number, number, number] => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/** The bits of drei's Line2 / LineSegments2 the overlay animates. */
type AnyLine = { material: { opacity: number }; visible: boolean };

function setOpacity(line: AnyLine | null, opacity: number) {
  if (!line) return;
  line.material.opacity = opacity;
  line.visible = opacity > 0.001;
}

/**
 * The DOM side of a dimension: its number, outside the canvas. The scene moves, fills and fades
 * these elements every frame, so no React work (and no extra React root) happens per frame.
 */
export interface LabelSlot {
  box: HTMLSpanElement | null;
  value: HTMLSpanElement | null;
}

export type LabelSlots = { current: LabelSlot[] };

interface MeasureProps {
  dim: Dimension;
  color: Color;
  final: string;
  slot: LabelSlots;
  elapsed: (now: number) => number;
}

const anchorPoint = new Vector3();

/** One dimension: its line draws itself from the start tick, the end tick riding its tip. */
function Measure({ dim, color, final, slot, elapsed }: MeasureProps) {
  const reach = useRef<Group>(null);
  const tip = useRef<Group>(null);
  const anchor = useRef<Object3D>(null);
  const startTick = useRef<AnyLine | null>(null);
  const extensions = useRef<(AnyLine | null)[]>([]);
  const span = minus(dim.to, dim.from);

  useFrame((state) => {
    const ms = elapsed(state.clock.elapsedTime);
    // A scene that renders on demand needs a frame requested for every tick of the measure moment.
    if (momentRunning(ms)) state.invalidate();
    const k = momentAt(ms, false).measure[dim.axis];
    reach.current?.scale.setScalar(Math.max(k, 1e-4));
    tip.current?.position.set(span[0] * k, span[1] * k, span[2] * k);
    if (tip.current) tip.current.visible = k > 0;
    setOpacity(startTick.current, k > 0 ? 1 : 0);
    for (const line of extensions.current) setOpacity(line, EXTENSION_OPACITY * k);

    const label = slot.current[dim.axis];
    if (!label?.box || !anchor.current) return;
    anchor.current.getWorldPosition(anchorPoint).project(state.camera);
    const x = ((anchorPoint.x + 1) / 2) * state.size.width;
    const y = ((1 - anchorPoint.y) / 2) * state.size.height;
    label.box.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
    label.box.style.opacity = String(Math.min(1, k * 2.5));
    if (label.value) {
      const text = k >= 1 ? final : String(Math.round(dim.value * k));
      if (label.value.textContent !== text) label.value.textContent = text;
    }
  });

  const lineProps = { color, lineWidth: 1, transparent: true, depthWrite: false, renderOrder: 4 } as const;

  return (
    <group>
      {dim.extensions.map((segment, i) => (
        <Line
          key={segment[0].join()}
          ref={(line) => {
            extensions.current[i] = line;
          }}
          points={[lift(segment[0]), lift(segment[1])]}
          {...lineProps}
          opacity={0}
        />
      ))}
      <Line
        ref={(line) => {
          startTick.current = line;
        }}
        points={[lift(dim.ticks[0][0]), lift(dim.ticks[0][1])]}
        {...lineProps}
        opacity={0}
      />
      <group position={lift(dim.from)}>
        <group ref={reach}>
          <Line points={[[0, 0, 0], span]} {...lineProps} />
        </group>
        <group ref={tip} visible={false}>
          <Line points={[minus(dim.ticks[1][0], dim.to), minus(dim.ticks[1][1], dim.to)]} {...lineProps} />
        </group>
      </group>
      <object3D ref={anchor} position={lift(dim.label)} />
    </group>
  );
}

export interface DimensionOverlayProps {
  sizeMm: Vec3;
  color: Color;
  /** The finished numbers, formatted for the locale (the canvas sits outside next-intl's tree). */
  values: [string, string, string];
  slots: LabelSlots;
  /** The model was already on the plate (the sample), or motion is reduced: no drawing, no counting. */
  instant: boolean;
}

/**
 * The model's bounding box measured in Glacier Blue: width, depth and height lines that draw
 * themselves one after another while their numbers count up, on the shared moment timeline.
 */
export function DimensionOverlay({ sizeMm, color, values, slots, instant }: DimensionOverlayProps) {
  const elapsed = useSceneMoment(instant);
  return (
    <group>
      {dimensions(sizeMm).map((dim) => (
        <Measure
          key={dim.axis}
          dim={dim}
          color={color}
          final={values[dim.axis]}
          slot={slots}
          elapsed={elapsed}
        />
      ))}
    </group>
  );
}

/** The three numbers, laid over the canvas; hidden until the scene places them. */
export function DimensionLabels({
  sizeMm,
  values,
  slots,
  stageMode = 'light',
}: Omit<DimensionOverlayProps, 'color' | 'instant'> & { stageMode?: StageMode }) {
  const slot = (axis: number) => {
    slots.current[axis] ??= { box: null, value: null };
    return slots.current[axis];
  };
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0">
      {dimensions(sizeMm).map((dim) => (
        <span
          key={dim.axis}
          ref={(box) => {
            slot(dim.axis).box = box;
          }}
          className="absolute top-0 left-0 opacity-0 will-change-transform"
        >
          <DimensionLabel
            value={values[dim.axis]}
            placement={dim.placement}
            stageMode={stageMode}
            valueRef={(value) => {
              slot(dim.axis).value = value;
            }}
          />
        </span>
      ))}
    </div>
  );
}
