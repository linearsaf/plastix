import { unzipSync } from 'three/addons/libs/fflate.module.js';

/*
 * A small 3MF reader for the plate preview: printable volumes in plate millimetres, each with the
 * extruder (AMS slot) the slicer assigned it.
 *
 * Why not three's ThreeMFLoader: its output is a tree of Groups that keeps neither object ids, nor
 * object types, nor which part a mesh came from, and it resolves components by id alone (ignoring
 * the production extension's `p:path`). Bambu Studio and OrcaSlicer key their extruder assignment
 * by object id and part id (Metadata/model_settings.config), and save negative volumes and
 * modifiers as `type="other"` objects that must not be drawn. So the archive is read here directly:
 * one unzip (fflate, as ThreeMFLoader uses), one DOMParser pass per model part.
 *
 * Out of scope: per-triangle colour painting (`paint_color`, Prusa's `mmu_segmentation`) is only
 * detected, not parsed; PrusaSlicer's own volume config; materials and textures.
 */

/** A printable volume: a triangle soup (xyz × 3 per triangle) and the extruder that prints it. */
export interface ThreeMfVolume {
  positions: Float32Array;
  /** 1-based, as the slicer numbers filaments. 1 when the file assigns nothing. */
  extruder: number;
}

export interface ThreeMfContents {
  volumes: ThreeMfVolume[];
  /** Bambu/Orca `filament_colour` per extruder (index 0 = extruder 1), `#rrggbb`. */
  filamentColors: (string | undefined)[];
  /** Some triangle carries colour painting the preview does not show. */
  painted: boolean;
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

function parseTransform(value: string | null): Affine {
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
  mesh: Element | undefined;
  components: Component[];
}

interface ModelPart {
  objects: Map<string, ObjectDef>;
  build: { objectId: string; transform: Affine }[];
  unit: number;
  painted: boolean;
}

interface PartSettings {
  extruder: number | undefined;
  subtype: string | undefined;
}

interface ObjectSettings {
  extruder: number | undefined;
  parts: Map<string, PartSettings>;
}

const byLocalName = (root: Element | Document, name: string) =>
  Array.from(root.getElementsByTagNameNS('*', name));
const childrenNamed = (parent: Element, name: string) =>
  Array.from(parent.children).filter((child) => child.localName === name);

function parseXml(text: string): Document {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (byLocalName(doc, 'parsererror').length > 0) throw new Error('3MF part is not well-formed XML');
  return doc;
}

const normalise = (path: string) => path.replace(/^\/+/, '');

function parseModelPart(text: string): ModelPart {
  const doc = parseXml(text);
  const model = doc.documentElement;
  if (model.localName !== 'model') throw new Error('3MF part has no <model>');

  const objects = new Map<string, ObjectDef>();
  for (const object of byLocalName(model, 'object')) {
    const id = object.getAttribute('id');
    if (!id) continue;
    const componentsNode = childrenNamed(object, 'components')[0];
    objects.set(id, {
      type: object.getAttribute('type') ?? 'model',
      mesh: childrenNamed(object, 'mesh')[0],
      components: componentsNode
        ? childrenNamed(componentsNode, 'component').map((component) => ({
            objectId: component.getAttribute('objectid') ?? '',
            path:
              component.getAttributeNS(PRODUCTION_NS, 'path') ??
              component.getAttribute('p:path') ??
              undefined,
            transform: parseTransform(component.getAttribute('transform')),
          }))
        : [],
    });
  }

  const buildNode = childrenNamed(model, 'build')[0];
  const build = buildNode
    ? childrenNamed(buildNode, 'item').map((item) => ({
        objectId: item.getAttribute('objectid') ?? '',
        transform: parseTransform(item.getAttribute('transform')),
      }))
    : [];

  return {
    objects,
    build,
    unit: UNIT_MM[model.getAttribute('unit') ?? 'millimeter'] ?? 1,
    painted: text.includes('paint_color=') || text.includes('mmu_segmentation='),
  };
}

/** Bambu Studio / OrcaSlicer: extruder per object and per part, and each part's subtype. */
function parseModelSettings(text: string | undefined): Map<string, ObjectSettings> {
  const settings = new Map<string, ObjectSettings>();
  if (!text) return settings;
  const doc = parseXml(text);
  const extruderOf = (node: Element) => {
    const meta = childrenNamed(node, 'metadata').find((m) => m.getAttribute('key') === 'extruder');
    const value = Number(meta?.getAttribute('value'));
    // 0 means "inherit" for a part.
    return Number.isInteger(value) && value > 0 ? value : undefined;
  };
  for (const object of byLocalName(doc, 'object')) {
    const id = object.getAttribute('id');
    if (!id) continue;
    const parts = new Map<string, PartSettings>();
    for (const part of childrenNamed(object, 'part')) {
      const partId = part.getAttribute('id');
      if (partId)
        parts.set(partId, { extruder: extruderOf(part), subtype: part.getAttribute('subtype') ?? undefined });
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

/** The mesh's triangles in plate space, as a flat non-indexed position list. */
function meshPositions(mesh: Element, transform: Affine): Float32Array {
  const vertexNodes = byLocalName(mesh, 'vertex');
  const vertices = new Float64Array(vertexNodes.length * 3);
  const t = transform as number[];
  vertexNodes.forEach((node, i) => {
    const x = Number(node.getAttribute('x'));
    const y = Number(node.getAttribute('y'));
    const z = Number(node.getAttribute('z'));
    vertices[i * 3] = x * (t[0] as number) + y * (t[3] as number) + z * (t[6] as number) + (t[9] as number);
    vertices[i * 3 + 1] =
      x * (t[1] as number) + y * (t[4] as number) + z * (t[7] as number) + (t[10] as number);
    vertices[i * 3 + 2] =
      x * (t[2] as number) + y * (t[5] as number) + z * (t[8] as number) + (t[11] as number);
  });

  const triangles = byLocalName(mesh, 'triangle');
  const positions = new Float32Array(triangles.length * 9);
  let offset = 0;
  for (const triangle of triangles) {
    const corners = [
      triangle.getAttribute('v1'),
      triangle.getAttribute('v2'),
      triangle.getAttribute('v3'),
    ].map(Number);
    if (!corners.every((v) => Number.isInteger(v) && v >= 0 && v < vertexNodes.length)) continue;
    for (const v of corners) {
      positions[offset++] = vertices[v * 3] as number;
      positions[offset++] = vertices[v * 3 + 1] as number;
      positions[offset++] = vertices[v * 3 + 2] as number;
    }
  }
  return offset === positions.length ? positions : positions.slice(0, offset);
}

export function read3mf(data: ArrayBuffer): ThreeMfContents {
  // Thumbnails, textures and slicing caches are never decompressed.
  const zip = unzipSync(new Uint8Array(data), {
    filter: (file) => /\.(model|rels)$/i.test(file.name) || /^Metadata\/[^/]+\.config$/i.test(file.name),
  });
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
    const target = byLocalName(parseXml(rels), 'Relationship').find((rel) =>
      rel.getAttribute('Type')?.endsWith(MODEL_REL),
    );
    if (target?.getAttribute('Target')) root = normalise(target.getAttribute('Target') as string);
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
  const volumes: ThreeMfVolume[] = [];
  let painted = false;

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
    const part = modelPart(path);
    const def = part.objects.get(objectId);
    if (!def || depth > 16 || NOT_PRINTED.has(def.type)) return;
    // A build item that is itself a mesh is its own (only) part.
    const partSettings = object?.parts.get(partId ?? (def.mesh ? objectId : ''));
    if (partSettings?.subtype && partSettings.subtype !== 'normal_part') return;

    if (def.mesh) {
      volumes.push({
        positions: meshPositions(def.mesh, transform),
        extruder: partSettings?.extruder ?? object?.extruder ?? 1,
      });
      painted ||= part.painted;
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
  for (const item of rootPart.build) {
    visit(root, item.objectId, compose(unit, item.transform), settings.get(item.objectId), undefined, 0);
  }

  return { volumes, filamentColors: parseFilamentColors(text('Metadata/project_settings.config')), painted };
}
