'use client';

import { Edges } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useRef } from 'react';
import type { BufferGeometry, Color, Group, MeshStandardMaterial } from 'three';
import { PLATE_CENTER } from '@/lib/plate-geometry.ts';
import { momentAt, momentRunning } from '@/lib/stage-motion.ts';
import { useSceneMoment } from './scene-moment.ts';
import type { FilamentLook } from './scene-palette.ts';

/** Above this, feature edges cost more to find than they add: the mesh reads through its shading. */
const EDGE_TRIANGLE_LIMIT = 150_000;
/** Faces meeting at a sharper angle than this get an edge in a contrasting shade of the filament. */
const EDGE_ANGLE = 32;

/** The triangles printed from one AMS slot, in that slot's filament. */
export interface ModelPart {
  geometry: BufferGeometry;
  look: FilamentLook;
}

interface PartProps extends ModelPart {
  /** 0 → 1 as the model lands: fades it in. */
  appear: { current: number };
  instantColor: boolean;
}

/** The bits of drei's edge line the part animates. */
type EdgeLine = { material: { opacity: number; color: Color } };

/** Edge outlines need the faces pushed back a hair so the lines win the depth test. */
const POLYGON_OFFSET = { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 } as const;

function Part({ geometry, look, appear, instantColor }: PartProps) {
  const material = useRef<MeshStandardMaterial>(null);
  const edges = useRef<EdgeLine | null>(null);
  const triangles = geometry.getAttribute('position').count / 3;
  const invalidate = useThree((s) => s.invalidate);
  const tint = look.color.getHex();

  // A new filament changes no three.js prop, so on a demand frameloop (reduced motion, off screen)
  // ask for the frame that starts the colour easing.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the look is the trigger, not an input.
  useEffect(() => {
    invalidate();
  }, [tint, look.opacity, look.roughness, invalidate]);

  // First colour without easing; later swatch changes ease toward the new filament in useFrame.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only the first look is copied.
  useLayoutEffect(() => {
    material.current?.color.copy(look.color);
  }, []);

  useFrame((state, delta) => {
    const m = material.current;
    if (!m) return;
    const ease = instantColor ? 1 : 1 - Math.exp(-delta * 14);
    if (!m.color.equals(look.color)) {
      m.color.lerp(look.color, ease);
      if (Math.abs(m.color.r - look.color.r) + Math.abs(m.color.g - look.color.g) < 1e-3)
        m.color.copy(look.color);
      state.invalidate();
    }
    m.roughness = look.roughness;
    m.metalness = look.metalness;
    const opacity = look.opacity * appear.current;
    const transparent = opacity < 1;
    if (m.transparent !== transparent) {
      m.transparent = transparent;
      m.needsUpdate = true;
    }
    m.opacity = opacity;
    const edge = edges.current;
    if (edge) {
      edge.material.opacity = look.edgeOpacity * appear.current;
      edge.material.color.copy(look.edge);
    }
  });

  return (
    <mesh geometry={geometry} castShadow>
      <meshStandardMaterial ref={material} metalness={0} {...POLYGON_OFFSET} />
      {triangles <= EDGE_TRIANGLE_LIMIT && (
        <Edges
          ref={(line) => {
            edges.current = line;
          }}
          threshold={EDGE_ANGLE}
          lineWidth={0.7}
          transparent
          depthWrite={false}
          renderOrder={3}
        />
      )}
    </mesh>
  );
}

export interface ModelMeshProps {
  parts: ModelPart[];
  /** Model height in mm: how far it drops from. */
  heightMm: number;
  /** Already on the plate (the sample) or reduced motion: no drop. */
  instant: boolean;
  reducedMotion: boolean;
}

/**
 * The model on the plate, Z up, centred on the plate and resting on it. When it arrives it drops
 * from just above and settles in one ease-out (≤ 400 ms), fading in as it falls; its shadow is
 * re-baked every frame of the drop, then left alone (the light turns with the plate).
 */
export function ModelMesh({ parts, heightMm, instant, reducedMotion }: ModelMeshProps) {
  const group = useRef<Group>(null);
  const appear = useRef(instant ? 1 : 0);
  const shadowSettled = useRef(false);
  const elapsed = useSceneMoment(instant);
  const drop = 18 + heightMm * 0.35;

  useFrame((state) => {
    const ms = elapsed(state.clock.elapsedTime);
    const { land } = momentAt(ms, false);
    // A scene that renders on demand needs a frame requested for every tick of the drop.
    if (momentRunning(ms)) state.invalidate();
    appear.current = Math.min(1, land * 2.2);
    if (group.current) group.current.position.z = drop * (1 - land);
    if (land < 1) {
      state.gl.shadowMap.needsUpdate = true;
    } else if (!shadowSettled.current) {
      shadowSettled.current = true;
      state.gl.shadowMap.needsUpdate = true;
      state.invalidate();
    }
  });

  return (
    <group position={[PLATE_CENTER[0], PLATE_CENTER[1], 0]}>
      <group ref={group} position={[0, 0, instant ? 0 : drop]}>
        {parts.map((part) => (
          <Part key={part.geometry.uuid} {...part} appear={appear} instantColor={reducedMotion} />
        ))}
      </group>
    </group>
  );
}
