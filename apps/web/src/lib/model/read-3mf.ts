import { unzipSync } from 'three/addons/libs/fflate.module.js';
import {
  countLeaves,
  decodePaint,
  forEachLeaf,
  isSplit,
  leafStates,
  majorityState,
  type PaintNode,
} from './paint-segmentation.ts';
import { attr, attrNS, childrenNamed, descendants, parseXml, type XmlElement } from './xml.ts';

/*
 * A small 3MF reader for the plate preview: printable volumes in plate millimetres, each with the
 * extruder (AMS slot) the slicer assigned it.
 *
 * Why not three's ThreeMFLoader: its output is a tree of Groups that keeps neither object ids, nor
 * object types, nor which part a mesh came from, and it resolves components by id alone (ignoring
 * the production extension's `p:path`). Bambu Studio and OrcaSlicer key their extruder assignment
 * by object id and part id (Metadata/model_settings.config), and save negative volumes and
 * modifiers as `type="other"` objects that must not be drawn. So the archive is read here directly:
 * one unzip (fflate, as ThreeMFLoader uses), one XML pass per model part. The XML reader is our own
 * (xml.ts) because this runs in a Web Worker, where DOMParser does not exist.
 *
 * Per-triangle colour painting (Bambu's `paint_color`, Prusa's `slic3rpe:mmu_segmentation`) is
 * decoded (paint-segmentation.ts): a painted triangle is cut into its painted pieces and each
 * piece goes to its filament's volume. State 0 keeps the part's own extruder.
 *
 * Resource limits, because the archive comes from a stranger: entries that claim more than
 * 512 MB are never inflated; the component walk visits at most MAX_VISITS objects and places at
 * most MAX_MESH_COPIES meshes and MAX_TRIANGLES triangles; painting may add at most
 * `maxPaintTriangles` pieces, beyond which each painted triangle takes its majority colour whole
 * (`paintSimplified`).
 *
 * Out of scope: PrusaSlicer's own volume config (its painting builds on extruder 1); materials and
 * textures.
 */

/**
 * A printable volume: a triangle soup (xyz × 3 per triangle) and the extruder that prints it. A
 * painted mesh gives one volume per filament.
 */
export interface ThreeMfVolume {
  positions: Float32Array;
  /** 1-based, as the slicer numbers filaments. 1 when the file assigns nothing. */
  extruder: number;
}

/** One build item: what the slicer shows as one object on the plate. */
export interface ThreeMfObject {
  volumes: ThreeMfVolume[];
}

export interface ThreeMfContents {
  /** Every volume of every object, in build order. */
  volumes: ThreeMfVolume[];
  /** The volumes per build item; items without anything printable are left out. */
  objects: ThreeMfObject[];
  /** Some triangle carries per-triangle colour painting. */
  painted: boolean;
  /** Bambu/Orca `filament_colour` per extruder (index 0 = extruder 1), `#rrggbb`. */
  filamentColors: (string | undefined)[];
  /** Painting was over the piece budget, so each painted triangle shows its majority colour whole. */
  paintSimplified: boolean;
}

export interface Read3mfOptions {
  /** Most painted pieces drawn as painted; MAX_PAINT_TRIANGLES by default. */
  maxPaintTriangles?: number;
}

/** Painted pieces (sub-triangles) drawn before falling back to one colour per triangle. */
export const MAX_PAINT_TRIANGLES = 5_000_000;
/** An archive entry that claims more than this when inflated is skipped unread. */
export const MAX_ENTRY_BYTES = 512 * 1024 * 1024;
/** Cumulative inflated byte cap across all filtered entries in a single 3MF archive. */
export const MAX_ARCHIVE_BYTES = 512 * 1024 * 1024;
/** Meshes the build may place through components (each copy of a mesh counts). */
const MAX_MESH_COPIES = 10_000;
/** Objects the walk may visit in all, meshes or not: bounds component fan-out. */
const MAX_VISITS = 100_000;
/** Triangles the build may place in all, before painting. */
const MAX_TRIANGLES = 20_000_000;

/** The only entries worth inflating: models, relationships and slicer configs, none oversized. */
export function wanted3mfEntry(file: { name: string; originalSize: number }): boolean {
  if (!(file.originalSize <= MAX_ENTRY_BYTES)) return false;
  return /\.(model|rels)$/i.test(file.name) || /^Metadata\/[^/]+\.config$/i.test(file.name);
}

/** Tracks cumulative uncompressed size across entries so zip bombs cannot stack under MAX_ENTRY_BYTES. */
export function create3mfEntryFilter(maxArchiveBytes = MAX_ARCHIVE_BYTES) {
  let totalBytes = 0;
  return (file: { name: string; originalSize: number }): boolean => {
    if (!wanted3mfEntry(file)) return false;
    if (totalBytes + file.originalSize > maxArchiveBytes) return false;
    totalBytes += file.originalSize;
    return true;
  };
}

const PRODUCTION_NS = 'http://schemas.microsoft.com/3dmanufacturing/production/2015/06';
const MODEL_REL = '/3dmodel';
const UNIT_MM: Record<string, number> = {
  micron: 0.001,
  millimeter: 1,
  centimeter: 10,
  inch: 25.4,
  foot: 304.8,
  meter: 1000,
};
/** Object types the printer does not print as a part: negative volumes, modifiers, supports. */
const NOT_PRINTED = new Set(['other', 'support', 'solidsupport', 'surface']);

/** Row-vector affine, as 3MF writes it: m00 m01 m02 m10 m11 m12 m20 m21 m22 m30 m31 m32. */
type Affine = readonly number[];
const IDENTITY: Affine = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];

function parseTransform(value: string | undefined): Affine {
  if (!value) return IDENTITY;
  const t = value.trim().split(/\s+/).map(Number);
  return t.length === 12 && t.every(Number.isFinite) ? t : IDENTITY;
}

/** `outer ∘ inner`: apply `inner` first (a component inside its object), then `outer`. */
function compose(outer: Affine, inner: Affine): Affine {
  const out: number[] = [];
  for (let i = 0; i < 4; i++) {
    const x = inner[i * 3] as number;
    const y = inner[i * 3 + 1] as number;
    const z = inner[i * 3 + 2] as number;
    const w = i === 3 ? 1 : 0;
    for (let k = 0; k < 3; k++) {
      out.push(
        x * (outer[k] as number) +
          y * (outer[3 + k] as number) +
          z * (outer[6 + k] as number) +
          w * (outer[9 + k] as number),
      );
    }
  }
  return out;
}

const scaling = (s: number): Affine => [s, 0, 0, 0, s, 0, 0, 0, s, 0, 0, 0];

interface Component {
  objectId: string;
  /** Model part holding the referenced object (production extension); the same part when absent. */
  path: string | undefined;
  transform: Affine;
}

interface ObjectDef {
  type: string;
  mesh: XmlElement | undefined;
  components: Component[];
}

interface ModelPart {
  objects: Map<string, ObjectDef>;
  build: { objectId: string; transform: Affine }[];
  unit: number;
  /** Some triangle may carry painting, so triangles are checked for paint codes. */
  hasPaint: boolean;
}

interface PartSettings {
  extruder: number | undefined;
  subtype: string | undefined;
}

interface ObjectSettings {
  extruder: number | undefined;
  parts: Map<string, PartSettings>;
}

const normalise = (path: string) => path.replace(/^\/+/, '');

function parseModelPart(text: string): ModelPart {
  const model = parseXml(text);
  if (model.localName !== 'model') throw new Error('3MF part has no <model>');

  const objects = new Map<string, ObjectDef>();
  for (const object of descendants(model, 'object')) {
    const id = attr(object, 'id');
    if (!id) continue;
    const componentsNode = childrenNamed(object, 'components')[0];
    objects.set(id, {
      type: attr(object, 'type') ?? 'model',
      mesh: childrenNamed(object, 'mesh')[0],
      components: componentsNode
        ? childrenNamed(componentsNode, 'component').map((component) => ({
            objectId: attr(component, 'objectid') ?? '',
            path: attrNS(component, PRODUCTION_NS, 'path') ?? attr(component, 'p:path'),
            transform: parseTransform(attr(component, 'transform')),
          }))
        : [],
    });
  }

  const buildNode = childrenNamed(model, 'build')[0];
  const build = buildNode
    ? childrenNamed(buildNode, 'item').map((item) => ({
        objectId: attr(item, 'objectid') ?? '',
        transform: parseTransform(attr(item, 'transform')),
      }))
    : [];

  return {
    objects,
    build,
    unit: UNIT_MM[attr(model, 'unit') ?? 'millimeter'] ?? 1,
    hasPaint: text.includes('paint_color=') || text.includes('mmu_segmentation='),
  };
}

/** Bambu Studio / OrcaSlicer: extruder per object and per part, and each part's subtype. */
function parseModelSettings(text: string | undefined): Map<string, ObjectSettings> {
  const settings = new Map<string, ObjectSettings>();
  if (!text) return settings;
  const doc = parseXml(text);
  const extruderOf = (node: XmlElement) => {
    const meta = childrenNamed(node, 'metadata').find((m) => attr(m, 'key') === 'extruder');
    const value = Number(meta && attr(meta, 'value'));
    // 0 means "inherit" for a part.
    return Number.isInteger(value) && value > 0 ? value : undefined;
  };
  for (const object of descendants(doc, 'object')) {
    const id = attr(object, 'id');
    if (!id) continue;
    const parts = new Map<string, PartSettings>();
    for (const part of childrenNamed(object, 'part')) {
      const partId = attr(part, 'id');
      if (partId) parts.set(partId, { extruder: extruderOf(part), subtype: attr(part, 'subtype') });
    }
    settings.set(id, { extruder: extruderOf(object), parts });
  }
  return settings;
}

const HEX_COLOR = /^#[0-9a-f]{6}/i;

/** Bambu Studio / OrcaSlicer project settings are JSON; `filament_colour` holds `#RRGGBB` per filament. */
function parseFilamentColors(text: string | undefined): (string | undefined)[] {
  if (!text) return [];
  try {
    const colours = (JSON.parse(text) as { filament_colour?: unknown }).filament_colour;
    if (!Array.isArray(colours)) return [];
    return colours.map((c) =>
      typeof c === 'string' && HEX_COLOR.test(c) ? c.slice(0, 7).toLowerCase() : undefined,
    );
  } catch {
    return [];
  }
}

/** A placed mesh: its triangles in plate space and the paint of each painted triangle. */
interface PlacedMesh {
  positions: Float32Array;
  /** Triangle index (in `positions`) → its decoded paint; absent when nothing is painted. */
  paint: Map<number, PaintNode> | undefined;
  extruder: number;
}

/** The mesh's triangles in plate space, as a flat non-indexed position list, with their paint. */
function placeMesh(mesh: XmlElement, transform: Affine, triangles: XmlElement[], withPaint: boolean) {
  const vertexNodes = descendants(mesh, 'vertex');
  const vertices = new Float64Array(vertexNodes.length * 3);
  const t = transform as number[];
  vertexNodes.forEach((node, i) => {
    const x = Number(attr(node, 'x'));
    const y = Number(attr(node, 'y'));
    const z = Number(attr(node, 'z'));
    vertices[i * 3] = x * (t[0] as number) + y * (t[3] as number) + z * (t[6] as number) + (t[9] as number);
    vertices[i * 3 + 1] =
      x * (t[1] as number) + y * (t[4] as number) + z * (t[7] as number) + (t[10] as number);
    vertices[i * 3 + 2] =
      x * (t[2] as number) + y * (t[5] as number) + z * (t[8] as number) + (t[11] as number);
  });

  const positions = new Float32Array(triangles.length * 9);
  const paint = withPaint ? new Map<number, PaintNode>() : undefined;
  let offset = 0;
  for (const triangle of triangles) {
    const corners = [attr(triangle, 'v1'), attr(triangle, 'v2'), attr(triangle, 'v3')].map(Number);
    if (!corners.every((v) => Number.isInteger(v) && v >= 0 && v < vertexNodes.length)) continue;
    if (paint) {
      const code = attr(triangle, 'paint_color') ?? attr(triangle, 'slic3rpe:mmu_segmentation');
      const node = code ? decodePaint(code) : undefined;
      if (node && (isSplit(node) || node.state !== 0)) paint.set(offset / 9, node);
    }
    for (const v of corners) {
      positions[offset++] = vertices[v * 3] as number;
      positions[offset++] = vertices[v * 3 + 1] as number;
      positions[offset++] = vertices[v * 3 + 2] as number;
    }
  }
  return {
    positions: offset === positions.length ? positions : positions.slice(0, offset),
    paint: paint && paint.size > 0 ? paint : undefined,
  };
}

/** State 0 is the part's own extruder; state n is extruder n. */
const extruderOfState = (state: number, base: number) => (state === 0 ? base : state);

/**
 * Splits a placed mesh into one volume per filament. With `whole`, each painted triangle keeps its
 * corners and takes its majority colour instead of being cut into pieces.
 */
function paintVolumes({ positions, paint, extruder }: PlacedMesh, whole: boolean): ThreeMfVolume[] {
  if (!paint) return [{ positions, extruder }];
  // Count first, so each filament's soup is allocated once.
  const counts = new Map<number, number>();
  const bump = (e: number) => counts.set(e, (counts.get(e) ?? 0) + 1);
  const triangles = positions.length / 9;
  counts.set(extruder, triangles - paint.size);
  for (const node of paint.values()) {
    if (whole) bump(extruderOfState(majorityState(node), extruder));
    else for (const state of leafStates(node)) bump(extruderOfState(state, extruder));
  }

  const soups = new Map<number, { data: Float32Array; at: number }>();
  for (const [e, n] of counts) if (n > 0) soups.set(e, { data: new Float32Array(n * 9), at: 0 });
  const push = (e: number, xyz: ArrayLike<number>, from: number, length: number) => {
    const soup = soups.get(e) as { data: Float32Array; at: number };
    for (let i = 0; i < length; i++) soup.data[soup.at + i] = xyz[from + i] as number;
    soup.at += length;
  };
  for (let t = 0; t < triangles; t++) {
    const node = paint.get(t);
    if (!node) push(extruder, positions, t * 9, 9);
    else if (whole) push(extruderOfState(majorityState(node), extruder), positions, t * 9, 9);
    else
      forEachLeaf(positions, t * 9, node, (a, b, c, state) => {
        const e = extruderOfState(state, extruder);
        push(e, a, 0, 3);
        push(e, b, 0, 3);
        push(e, c, 0, 3);
      });
  }
  return [...soups].map(([e, soup]) => ({ positions: soup.data, extruder: e }));
}

export function read3mf(data: ArrayBuffer, options: Read3mfOptions = {}): ThreeMfContents {
  // Thumbnails, textures and slicing caches are never decompressed.
  const zip = unzipSync(new Uint8Array(data), { filter: create3mfEntryFilter() });
  const entries = new Map(Object.entries(zip).map(([name, bytes]) => [name.toLowerCase(), bytes]));
  const decoder = new TextDecoder();
  const text = (path: string) => {
    const bytes = entries.get(normalise(path).toLowerCase());
    return bytes ? decoder.decode(bytes) : undefined;
  };

  // The package relationships name the root model; fall back to the conventional location.
  let root = '3D/3dmodel.model';
  const rels = text('_rels/.rels');
  if (rels) {
    const target = descendants(parseXml(rels), 'Relationship').find((rel) =>
      attr(rel, 'Type')?.endsWith(MODEL_REL),
    );
    const targetPath = target && attr(target, 'Target');
    if (targetPath) root = normalise(targetPath);
  }

  const parts = new Map<string, ModelPart>();
  const modelPart = (path: string) => {
    const key = normalise(path).toLowerCase();
    let part = parts.get(key);
    if (!part) {
      const source = text(key);
      if (source === undefined) throw new Error(`3MF part missing: ${path}`);
      part = parseModelPart(source);
      parts.set(key, part);
    }
    return part;
  };

  const rootPart = modelPart(root);
  const settings = parseModelSettings(text('Metadata/model_settings.config'));
  const placed: PlacedMesh[] = [];
  let copies = 0;
  let visits = 0;
  let triangleTotal = 0;

  /**
   * Walks an object down to its meshes. `partId` is the first-level component's object id: Bambu
   * Studio numbers an object's parts by it in model_settings.config.
   */
  const visit = (
    path: string,
    objectId: string,
    transform: Affine,
    object: ObjectSettings | undefined,
    partId: string | undefined,
    depth: number,
  ) => {
    visits += 1;
    if (visits > MAX_VISITS) throw new Error('3MF component tree is larger than the preview reads');
    const part = modelPart(path);
    const def = part.objects.get(objectId);
    if (!def || depth > 16 || NOT_PRINTED.has(def.type)) return;
    // A build item that is itself a mesh is its own (only) part.
    const partSettings = object?.parts.get(partId ?? (def.mesh ? objectId : ''));
    if (partSettings?.subtype && partSettings.subtype !== 'normal_part') return;

    if (def.mesh) {
      const triangles = descendants(def.mesh, 'triangle');
      copies += 1;
      triangleTotal += triangles.length;
      if (copies > MAX_MESH_COPIES || triangleTotal > MAX_TRIANGLES)
        throw new Error('3MF places more meshes than the preview reads');
      placed.push({
        ...placeMesh(def.mesh, transform, triangles, part.hasPaint),
        extruder: partSettings?.extruder ?? object?.extruder ?? 1,
      });
    }
    for (const component of def.components) {
      visit(
        component.path ?? path,
        component.objectId,
        compose(transform, component.transform),
        object,
        partId ?? component.objectId,
        depth + 1,
      );
    }
  };

  const unit = scaling(rootPart.unit);
  /** Where each build item's meshes start in `placed`. */
  const itemStarts: number[] = [];
  for (const item of rootPart.build) {
    itemStarts.push(placed.length);
    visit(root, item.objectId, compose(unit, item.transform), settings.get(item.objectId), undefined, 0);
  }

  // Every painted piece counts against the budget; over it, painted triangles stay whole.
  let pieces = 0;
  for (const mesh of placed) for (const node of mesh.paint?.values() ?? []) pieces += countLeaves(node);
  const paintSimplified = pieces > (options.maxPaintTriangles ?? MAX_PAINT_TRIANGLES);

  const objects = itemStarts
    .map((start, i) => ({
      volumes: placed
        .slice(start, itemStarts[i + 1] ?? placed.length)
        .flatMap((mesh) => paintVolumes(mesh, paintSimplified)),
    }))
    .filter((object) => object.volumes.some((volume) => volume.positions.length > 0));

  return {
    volumes: objects.flatMap((object) => object.volumes),
    objects,
    painted: placed.some((mesh) => mesh.paint !== undefined),
    filamentColors: parseFilamentColors(text('Metadata/project_settings.config')),
    paintSimplified,
  };
}
