import {
  AmbientLight,
  DirectionalLight,
  EdgesGeometry,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  OrthographicCamera,
  PCFShadowMap,
  PlaneGeometry,
  Scene,
  ShadowMaterial,
  Vector3,
  WebGLRenderer,
} from 'three';
import { filamentLook, readPalette } from '@/components/stage/scene-palette.ts';
import type { DemoFilament } from './demo-filaments.ts';
import type { LoadedModel } from './load-model.ts';
import {
  boxCorners,
  CAMERA_BASIS,
  FIT_MARGIN,
  frameOf,
  modelBox,
  PLATE_CENTER,
  type Vec3,
} from './plate-geometry.ts';

export interface SnapshotSize {
  width: 1600;
  height: 1200;
}

/** Same threshold the plate scene uses: past this, feature edges cost more than they add. */
const EDGE_TRIANGLE_LIMIT = 150_000;
const EDGE_ANGLE = 32;

const token = (name: string, fallback: string) =>
  getComputedStyle(document.documentElement).getPropertyValue(`--color-${name}`).trim() || fallback;

const toVector = ([x, y, z]: Vec3) => new Vector3(x, y, z);

/**
 * Draws the model on the light studio stage, in the plate scene's camera and light, and returns it
 * as a PNG. One offscreen renderer, rendered once and disposed; the model's own geometry is the
 * caller's to free.
 */
export async function renderCatalogSnapshot(
  model: LoadedModel,
  filament: DemoFilament,
  size: SnapshotSize,
): Promise<Blob> {
  const { width, height } = size;
  const renderer = new WebGLRenderer({
    antialias: true,
    alpha: true,
    preserveDrawingBuffer: true,
  });
  const disposables: Array<{ dispose(): void }> = [];
  try {
    renderer.setPixelRatio(1);
    renderer.setSize(width, height, false);
    renderer.setClearColor(0x000000, 0);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;

    const palette = readPalette();
    const look = filamentLook(palette, 'pla', filament);

    // Slicer space (mm, Z up), the model centred on the plate centre and resting on Z = 0.
    const scene = new Scene();
    const anchor = new Object3D();
    anchor.position.set(PLATE_CENTER[0], PLATE_CENTER[1], 0);
    scene.add(anchor);

    const material = new MeshStandardMaterial({
      color: look.color,
      roughness: look.roughness,
      metalness: look.metalness,
      transparent: look.opacity < 1,
      opacity: look.opacity,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });
    disposables.push(material);
    const mesh = new Mesh(model.geometry, material);
    mesh.castShadow = true;
    anchor.add(mesh);

    if (model.geometry.getAttribute('position').count / 3 <= EDGE_TRIANGLE_LIMIT) {
      const edgeGeometry = new EdgesGeometry(model.geometry, EDGE_ANGLE);
      const edgeMaterial = new LineBasicMaterial({
        color: look.edge,
        transparent: true,
        opacity: look.edgeOpacity,
        depthWrite: false,
      });
      disposables.push(edgeGeometry, edgeMaterial);
      const edges = new LineSegments(edgeGeometry, edgeMaterial);
      edges.renderOrder = 3;
      anchor.add(edges);
    }

    const reach = Math.max(...model.sizeMm) * 2;
    const ground = new PlaneGeometry(reach * 2, reach * 2);
    const groundMaterial = new ShadowMaterial({ color: palette.shadow, opacity: 0.22, transparent: true });
    disposables.push(ground, groundMaterial);
    const floor = new Mesh(ground, groundMaterial);
    floor.position.z = -0.05;
    floor.receiveShadow = true;
    anchor.add(floor);

    scene.add(new AmbientLight(palette.light, 1.95));
    const sun = new DirectionalLight(palette.light, 2.6);
    sun.position.set(-116, -220, 312).add(toVector(PLATE_CENTER));
    sun.target = anchor;
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.radius = 7;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.3;
    const half = reach;
    Object.assign(sun.shadow.camera, {
      left: -half,
      right: half,
      top: half,
      bottom: -half,
      near: 1,
      far: 1500,
    });
    scene.add(sun);

    // The plate scene's camera direction; the frame is the model's box alone, centred, with the
    // same margin the stage keeps, on the 4:3 canvas.
    const frame = frameOf(boxCorners(modelBox(model.sizeMm)));
    const right = toVector(CAMERA_BASIS.right);
    const up = toVector(CAMERA_BASIS.up);
    const toCamera = toVector(CAMERA_BASIS.back);
    const target = toVector(PLATE_CENTER)
      .add(right.clone().multiplyScalar(frame.u))
      .add(up.clone().multiplyScalar(frame.v));
    const halfHeight = Math.max(frame.halfHeight, (frame.halfWidth * height) / width) * FIT_MARGIN;
    const halfWidth = (halfHeight * width) / height;
    const camera = new OrthographicCamera(-halfWidth, halfWidth, halfHeight, -halfHeight, 1, 8000);
    camera.up.set(0, 0, 1);
    camera.position.copy(target).add(toCamera.multiplyScalar(2000));
    camera.lookAt(target);
    camera.updateMatrixWorld(true);
    scene.updateMatrixWorld(true);

    renderer.render(scene, camera);

    // The stage's studio gradient (the `stage-light` utility) behind the transparent render.
    const out = document.createElement('canvas');
    out.width = width;
    out.height = height;
    const context = out.getContext('2d');
    if (!context) throw new Error('2D canvas unavailable');
    const cx = width * 0.5;
    const cy = height * 0.48;
    const farthest = Math.hypot(Math.max(cx, width - cx), Math.max(cy, height - cy));
    const backdrop = context.createRadialGradient(cx, cy, 0, cx, cy, farthest);
    backdrop.addColorStop(0, token('stage-light-center', 'white'));
    backdrop.addColorStop(0.82, token('stage-light-edge', 'gainsboro'));
    backdrop.addColorStop(1, token('stage-light-edge', 'gainsboro'));
    context.fillStyle = backdrop;
    context.fillRect(0, 0, width, height);
    context.drawImage(renderer.domElement, 0, 0);

    return await new Promise<Blob>((resolve, reject) => {
      out.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('PNG encoding failed'))), 'image/png');
    });
  } finally {
    for (const item of disposables) item.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }
}
