'use client';

import { Box, LoaderCircle } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { cx } from '@/lib/cx.ts';

function disposeThreeTree(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.geometry?.dispose();
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) mat?.dispose();
  });
}

export interface CatalogViewerProps {
  previewUrl: string | null;
  colorHex?: string | undefined;
  label: string;
}

type StageMode = 'light' | 'dark';

function hasWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return Boolean(gl);
  } catch {
    return false;
  }
}

export function CatalogViewer({ previewUrl, colorHex, label }: CatalogViewerProps) {
  const tDetail = useTranslations('library.detail');
  const tStage = useTranslations('home.stage');
  const containerRef = useRef<HTMLDivElement>(null);
  const loadedGroupRef = useRef<THREE.Object3D | null>(null);
  const [stageMode, setStageMode] = useState<StageMode>('light');
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'unavailable'>(
    previewUrl ? 'loading' : 'unavailable',
  );

  // Recolor loaded single-color GLB meshes live when filament color changes without reloading network bytes.
  useEffect(() => {
    const group = loadedGroupRef.current;
    if (!group || !colorHex) return;
    group.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (mat instanceof THREE.MeshStandardMaterial && !mat.vertexColors) {
          mat.color.set(colorHex);
          mat.needsUpdate = true;
        }
      }
    });
  }, [colorHex]);

  useEffect(() => {
    if (!previewUrl || !hasWebGL()) {
      setStatus('unavailable');
      return;
    }
    const container = containerRef.current;
    if (!container) return;

    let cancelled = false;
    let frameId = 0;
    setStatus('loading');

    const width = Math.max(280, container.clientWidth || 480);
    const height = Math.max(240, container.clientHeight || 360);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(stageMode === 'light' ? 0xf2f4f8 : 0x161b26);

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 2000);
    camera.position.set(160, 130, 160);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.domElement.className = 'block size-full';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const hemi = new THREE.HemisphereLight(0xffffff, 0x94a3b8, 1.1);
    const key = new THREE.DirectionalLight(0xffffff, 1.45);
    key.position.set(140, 220, 120);
    const rim = new THREE.DirectionalLight(0xdbeafe, 0.7);
    rim.position.set(-140, 90, -130);
    scene.add(hemi, key, rim);

    const plateColor = stageMode === 'light' ? 0xdbe4ef : 0x222938;
    const gridColor = stageMode === 'light' ? 0xb4c2d4 : 0x334155;
    const plate = new THREE.Mesh(
      new THREE.PlaneGeometry(256, 256),
      new THREE.MeshStandardMaterial({ color: plateColor, roughness: 0.9, metalness: 0.05 }),
    );
    plate.rotation.x = -Math.PI / 2;
    plate.position.y = -0.1;
    scene.add(plate);

    const grid = new THREE.GridHelper(256, 16, gridColor, gridColor);
    scene.add(grid);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 40;
    controls.maxDistance = 520;

    const loader = new GLTFLoader();
    loader.load(
      previewUrl,
      (gltf) => {
        if (cancelled) {
          disposeThreeTree(gltf.scene);
          return;
        }
        const root = gltf.scene;
        const box = new THREE.Box3().setFromObject(root);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);

        root.position.set(-center.x, -box.min.y, -center.z);
        if (colorHex) {
          root.traverse((obj) => {
            if (!(obj instanceof THREE.Mesh)) return;
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            for (const mat of mats) {
              if (mat instanceof THREE.MeshStandardMaterial && !mat.vertexColors) {
                mat.color.set(colorHex);
                mat.roughness = Math.max(0.35, mat.roughness);
              }
            }
          });
        }
        loadedGroupRef.current = root;
        scene.add(root);

        const maxDim = Math.max(size.x, size.y, size.z, 40);
        const dist = maxDim * 1.9;
        camera.position.set(dist * 0.85, dist * 0.65, dist * 0.85);
        controls.target.set(0, size.y * 0.45, 0);
        controls.update();
        setStatus('ready');
      },
      undefined,
      () => {
        if (!cancelled) setStatus('unavailable');
      },
    );

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.max(240, Math.round(entry.contentRect.width));
      const h = Math.max(220, Math.round(entry.contentRect.height));
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    const renderLoop = () => {
      if (cancelled) return;
      frameId = requestAnimationFrame(renderLoop);
      controls.update();
      renderer.render(scene, camera);
    };
    renderLoop();

    return () => {
      cancelled = true;
      cancelAnimationFrame(frameId);
      resizeObserver.disconnect();
      controls.dispose();
      if (loadedGroupRef.current) {
        disposeThreeTree(loadedGroupRef.current);
        loadedGroupRef.current = null;
      }
      disposeThreeTree(scene);
      renderer.dispose();
      container.innerHTML = '';
    };
  }, [previewUrl, stageMode, colorHex]);

  return (
    <div
      data-squircle={24}
      className={cx(
        'sq-stage relative aspect-[4/3] w-full overflow-hidden border border-line',
        stageMode === 'light' ? 'stage-light' : 'stage-dark',
      )}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-3 left-3 z-10 size-3 border-current border-t border-l opacity-25"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-3 right-3 z-10 size-3 border-current border-t border-r opacity-25"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute bottom-3 left-3 z-10 size-3 border-current border-b border-l opacity-25"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute right-3 bottom-3 z-10 size-3 border-current border-r border-b opacity-25"
      />

      <div className="absolute top-3 right-3 z-20 flex items-center gap-1 border border-line bg-raised/90 p-0.5 text-[11px] font-mono">
        {(['light', 'dark'] as const).map((mode) => (
          <button
            key={mode}
            type="button"
            aria-pressed={stageMode === mode}
            onClick={() => setStageMode(mode)}
            className={cx(
              'cursor-pointer px-2 py-0.5',
              stageMode === mode ? 'bg-ink text-raised' : 'text-ink-soft hover:text-ink',
            )}
          >
            {mode === 'light' ? tStage('modeLight') : tStage('modeDark')}
          </button>
        ))}
      </div>

      <div ref={containerRef} role="img" aria-label={label} className="size-full" />

      {status === 'loading' && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-paper/70">
          <LoaderCircle className="size-6 animate-spin text-ink-soft" aria-hidden="true" />
        </div>
      )}

      {status === 'unavailable' && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-glacier/15 p-6 text-center text-ink-soft">
          <Box className="size-8 opacity-75" strokeWidth={1.5} aria-hidden="true" />
          <p className="max-w-[34ch] text-[13.5px]">{tDetail('noPreview')}</p>
        </div>
      )}
    </div>
  );
}
