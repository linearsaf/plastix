"""Model checks from PRD §5 (file, mesh health, dimensions, detail vs nozzle, material) on trimesh."""

from __future__ import annotations

import xml.etree.ElementTree as ET
import zipfile
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np
import trimesh

SUPPORTED_EXTENSIONS = {".stl", ".3mf", ".obj"}
MAX_FILE_BYTES = 100 * 1024 * 1024
MAX_ZIP_ENTRIES = 1000
MAX_ZIP_TOTAL_BYTES = 1024 * 1024 * 1024
MAX_ZIP_RATIO = 100
ZIP_RATIO_MIN_BYTES = 10 * 1024 * 1024
ENCLOSURE_MATERIALS = {"ABS", "ASA"}
MULTI_COLOR_MATERIALS = {"PLA", "PETG"}
MAX_AMS_SLOTS = 4
STATUS_RANK = {"PASS": 0, "WARN": 1, "MANUAL_REVIEW": 2, "REJECT": 3}

UNIT_MM = {
    "micron": 0.001,
    "millimeter": 1.0,
    "centimeter": 10.0,
    "inch": 25.4,
    "foot": 304.8,
    "meter": 1000.0,
}
NOT_PRINTED_TYPES = {"other", "support", "solidsupport", "surface"}
PRODUCTION_PATH_ATTR = "{http://schemas.microsoft.com/3dmanufacturing/production/2015/06}path"
MAX_3MF_VISITS = 100_000
MAX_3MF_DEPTH = 16
MAX_3MF_COPIES = 10_000
MAX_3MF_TRIANGLES = 20_000_000
MAX_PAINT_DEPTH = 32
HEX_DIGITS = "0123456789ABCDEF"


@dataclass
class ThreeMfSubmesh:
    vertices: np.ndarray
    faces: np.ndarray
    extruder: int
    paint_colors: list[str | None] | None
    item_index: int

Check = dict[str, Any]


def make_check(code: str, status: str, message: str, **details: Any) -> Check:
    return {"code": code, "status": status, "message": message, "details": details}


def worst(statuses: list[str]) -> str:
    return max(statuses, key=STATUS_RANK.__getitem__, default="PASS")


def archive_problem(path: Path) -> str | None:
    """Path traversal and zip-bomb guard for 3MF archives; None when safe."""
    try:
        with zipfile.ZipFile(path) as zf:
            infos = zf.infolist()
    except zipfile.BadZipFile:
        return "File 3MF bukan arsip ZIP yang valid."
    if len(infos) > MAX_ZIP_ENTRIES:
        return f"Arsip 3MF berisi terlalu banyak entri ({len(infos)})."
    total = 0
    for info in infos:
        name = info.filename.replace("\\", "/")
        if name.startswith("/") or ".." in name.split("/") or ":" in name:
            return f"Arsip 3MF berisi path berbahaya: {info.filename}"
        total += info.file_size
        if total > MAX_ZIP_TOTAL_BYTES:
            return "Isi arsip 3MF melebihi batas aman 1 GB."
        if info.file_size > ZIP_RATIO_MIN_BYTES and info.file_size > MAX_ZIP_RATIO * max(info.compress_size, 1):
            return "Arsip 3MF terkompresi secara tidak wajar (kemungkinan zip bomb)."
    return None


def _norm_entry(path: str) -> str:
    return path.replace("\\", "/").lstrip("/").lower()


def _local(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def _parse_3mf_transform(raw: str | None) -> np.ndarray:
    if not raw:
        return np.eye(4, dtype=np.float64)
    parts = raw.strip().split()
    if len(parts) != 12:
        return np.eye(4, dtype=np.float64)
    try:
        t = [float(x) for x in parts]
    except ValueError:
        return np.eye(4, dtype=np.float64)
    if not all(np.isfinite(t)):
        return np.eye(4, dtype=np.float64)
    return np.array(
        [
            [t[0], t[3], t[6], t[9]],
            [t[1], t[4], t[7], t[10]],
            [t[2], t[5], t[8], t[11]],
            [0.0, 0.0, 0.0, 1.0],
        ],
        dtype=np.float64,
    )


def _decode_paint_node(code: str) -> tuple[int, int, Any] | int | None:
    """Decode Bambu/Prusa `paint_color` hex string into leaf `int` state or `(sides, special, children)`."""
    try:
        nibbles = [int(ch, 16) for ch in reversed(code)]
    except ValueError:
        return None
    idx = 0

    def read() -> int:
        nonlocal idx
        if idx >= len(nibbles):
            raise ValueError("eof")
        val = nibbles[idx]
        idx += 1
        return val

    def walk(depth: int) -> tuple[int, int, list[Any]] | int:
        if depth > MAX_PAINT_DEPTH:
            raise ValueError("depth")
        nibble = read()
        sides = nibble & 0b11
        high = nibble >> 2
        if sides == 0:
            if high < 3:
                return high
            state = 3
            more = read()
            while more == 0xF:
                state += 15
                more = read()
            return state + more
        if high > 2 or (sides == 3 and high != 0):
            raise ValueError("split")
        children: list[Any] = [None] * (sides + 1)
        for child in range(sides, -1, -1):
            children[child] = walk(depth + 1)
        return (sides, high, children)

    try:
        return walk(0)
    except ValueError:
        return None


def decode_paint_states(code: str) -> set[int]:
    """Return all non-zero 1-based extruder states referenced inside a `paint_color` code."""
    node = _decode_paint_node(code)
    if node is None:
        return set()
    states: set[int] = set()

    def collect(n: Any) -> None:
        if isinstance(n, int):
            if n > 0:
                states.add(n)
        else:
            for child in n[2]:
                collect(child)

    collect(node)
    return states


def _encode_paint_node(node: Any, out: list[int]) -> None:
    if isinstance(node, int):
        if node < 3:
            out.append(node << 2)
        else:
            out.append(0xC)
            rem = node - 3
            while rem >= 15:
                out.append(0xF)
                rem -= 15
            out.append(rem)
        return
    sides, special, children = node
    out.append((special << 2) | sides)
    for child in reversed(children):
        _encode_paint_node(child, out)


def remap_paint_code(code: str, slot_map: dict[int, int]) -> str | None:
    """Remap every non-zero paint state via `slot_map`, re-encoding back to a Bambu `paint_color` string."""
    node = _decode_paint_node(code)
    if node is None:
        return None

    def remap(n: Any) -> Any:
        if isinstance(n, int):
            return 0 if n == 0 else slot_map.get(n, 1)
        return (n[0], n[1], [remap(c) for c in n[2]])

    remapped = remap(node)
    if isinstance(remapped, int) and remapped == 0:
        return None
    nibbles: list[int] = []
    _encode_paint_node(remapped, nibbles)
    return "".join(HEX_DIGITS[n] for n in reversed(nibbles))


def _parse_model_settings(data: bytes | None) -> dict[str, dict[str, Any]]:
    settings: dict[str, dict[str, Any]] = {}
    if not data:
        return settings

    def extruder_of(node: ET.Element) -> int | None:
        for child in node:
            if _local(child.tag) == "metadata" and child.attrib.get("key") == "extruder":
                try:
                    val = int(child.attrib.get("value", "0"))
                    return val if val > 0 else None
                except ValueError:
                    return None
        return None

    doc = ET.fromstring(data)
    for obj in doc.iter():
        if _local(obj.tag) != "object":
            continue
        oid = obj.attrib.get("id")
        if not oid:
            continue
        parts: dict[str, dict[str, Any]] = {}
        for child in obj:
            if _local(child.tag) == "part":
                pid = child.attrib.get("id")
                if pid:
                    parts[pid] = {"subtype": child.attrib.get("subtype"), "extruder": extruder_of(child)}
        settings[oid] = {"extruder": extruder_of(obj), "parts": parts}
    return settings


def _extract_3mf_mesh(mesh_el: ET.Element) -> tuple[np.ndarray, np.ndarray, list[str | None] | None]:
    verts_list: list[list[float]] = []
    tris_list: list[list[int]] = []
    paint_list: list[str | None] = []
    has_paint = False
    for child in mesh_el:
        name = _local(child.tag)
        if name == "vertices":
            for v in child:
                if _local(v.tag) == "vertex":
                    verts_list.append([float(v.attrib["x"]), float(v.attrib["y"]), float(v.attrib["z"])])
        elif name == "triangles":
            for t in child:
                if _local(t.tag) == "triangle":
                    tris_list.append([int(t.attrib["v1"]), int(t.attrib["v2"]), int(t.attrib["v3"])])
                    code = t.attrib.get("paint_color")
                    if code is None:
                        code = next(
                            (val for k, val in t.attrib.items() if k.endswith("mmu_segmentation")),
                            None,
                        )
                    if code:
                        has_paint = True
                    paint_list.append(code if code else None)
    if not verts_list or not tris_list:
        return np.empty((0, 3), dtype=np.float64), np.empty((0, 3), dtype=np.int64), None
    verts = np.asarray(verts_list, dtype=np.float64)
    faces = np.asarray(tris_list, dtype=np.int64)
    valid = np.all((faces >= 0) & (faces < len(verts)), axis=1)
    valid_faces = faces[valid]
    if not has_paint:
        return verts, valid_faces, None
    valid_paint = [p for p, ok in zip(paint_list, valid) if ok]
    return verts, valid_faces, valid_paint


def _parse_3mf_part(data: bytes) -> dict[str, Any]:
    model = ET.fromstring(data)
    if _local(model.tag) != "model":
        raise ValueError("3MF part has no <model>")
    unit = UNIT_MM.get(model.attrib.get("unit", "millimeter"), 1.0)
    objects: dict[str, dict[str, Any]] = {}
    build: list[tuple[str, np.ndarray]] = []

    for child in model:
        cname = _local(child.tag)
        if cname == "resources":
            for res_child in child:
                if _local(res_child.tag) != "object":
                    continue
                oid = res_child.attrib.get("id")
                if not oid:
                    continue
                mesh_el = None
                components: list[tuple[str, str | None, np.ndarray]] = []
                for obj_child in res_child:
                    oname = _local(obj_child.tag)
                    if oname == "mesh":
                        mesh_el = obj_child
                    elif oname == "components":
                        for comp in obj_child:
                            if _local(comp.tag) != "component":
                                continue
                            cpath = comp.attrib.get(PRODUCTION_PATH_ATTR)
                            if cpath is None:
                                cpath = next((val for k, val in comp.attrib.items() if _local(k) == "path"), None)
                            components.append(
                                (comp.attrib.get("objectid", ""), cpath, _parse_3mf_transform(comp.attrib.get("transform")))
                            )
                objects[oid] = {
                    "type": res_child.attrib.get("type", "model"),
                    "mesh_el": mesh_el,
                    "components": components,
                }
        elif cname == "build":
            for item in child:
                if _local(item.tag) == "item":
                    oid = item.attrib.get("objectid", "")
                    build.append((oid, _parse_3mf_transform(item.attrib.get("transform"))))

    return {"unit": unit, "objects": objects, "build": build}


def load_3mf_scene(path: Path) -> tuple[list[trimesh.Trimesh], list[ThreeMfSubmesh], list[int]]:
    """
    Load printable 3MF build items, resolving Production Extension `p:path` and skipping non-printed parts.
    Returns `(build_item_meshes, per_extruder_submeshes, sorted_used_extruders)`.
    """
    with zipfile.ZipFile(path) as zf:
        entries = {_norm_entry(name): name for name in zf.namelist()}

        def read_entry(entry_path: str) -> bytes | None:
            actual = entries.get(_norm_entry(entry_path))
            return zf.read(actual) if actual is not None else None

        root_path = "3D/3dmodel.model"
        rels_data = read_entry("_rels/.rels")
        if rels_data:
            rels_doc = ET.fromstring(rels_data)
            for rel in rels_doc.iter():
                if _local(rel.tag) == "Relationship" and rel.attrib.get("Type", "").endswith("/3dmodel"):
                    target = rel.attrib.get("Target")
                    if target:
                        root_path = _norm_entry(target)
                    break

        part_cache: dict[str, dict[str, Any]] = {}
        mesh_cache: dict[tuple[str, str], tuple[np.ndarray, np.ndarray, list[str | None] | None]] = {}

        def get_part(entry_path: str) -> dict[str, Any]:
            key = _norm_entry(entry_path)
            part = part_cache.get(key)
            if part is None:
                raw = read_entry(key)
                if raw is None:
                    raise ValueError(f"3MF part missing: {entry_path}")
                part = _parse_3mf_part(raw)
                part_cache[key] = part
            return part

        root_part = get_part(root_path)
        settings = _parse_model_settings(read_entry("Metadata/model_settings.config"))
        unit_scale = float(root_part["unit"])
        unit_matrix = np.diag([unit_scale, unit_scale, unit_scale, 1.0])

        visits = 0
        copies = 0
        tri_total = 0
        out_parts: list[trimesh.Trimesh] = []
        submeshes: list[ThreeMfSubmesh] = []
        used_extruders: set[int] = set()

        def visit(
            entry_path: str,
            oid: str,
            transform: np.ndarray,
            obj_settings: dict[str, Any] | None,
            part_id: str | None,
            depth: int,
            item_idx: int,
            acc: list[trimesh.Trimesh],
        ) -> None:
            nonlocal visits, copies, tri_total
            visits += 1
            if visits > MAX_3MF_VISITS:
                raise ValueError("3MF component tree too large")
            part = get_part(entry_path)
            obj = part["objects"].get(oid)
            if obj is None or depth > MAX_3MF_DEPTH or obj["type"] in NOT_PRINTED_TYPES:
                return
            effective_part_id = part_id if part_id is not None else (oid if obj["mesh_el"] is not None else "")
            part_info = obj_settings["parts"].get(effective_part_id) if obj_settings else None
            subtype = part_info.get("subtype") if part_info else None
            if subtype and subtype != "normal_part":
                return

            extruder = (
                (part_info.get("extruder") if part_info else None)
                or (obj_settings.get("extruder") if obj_settings else None)
                or 1
            )

            mesh_el = obj["mesh_el"]
            if mesh_el is not None:
                key = (_norm_entry(entry_path), oid)
                cached = mesh_cache.get(key)
                if cached is None:
                    cached = _extract_3mf_mesh(mesh_el)
                    mesh_cache[key] = cached
                verts, faces, paint_colors = cached
                copies += 1
                tri_total += len(faces)
                if copies > MAX_3MF_COPIES or tri_total > MAX_3MF_TRIANGLES:
                    raise ValueError("3MF exceeds mesh/triangle limit")
                if len(faces) >= 4:
                    world_verts = verts @ transform[:3, :3].T + transform[:3, 3]
                    world_faces = faces[:, [0, 2, 1]] if np.linalg.det(transform[:3, :3]) < 0 else faces
                    acc.append(trimesh.Trimesh(vertices=world_verts, faces=world_faces, process=True))
                    submeshes.append(
                        ThreeMfSubmesh(
                            vertices=world_verts,
                            faces=world_faces,
                            extruder=extruder,
                            paint_colors=paint_colors,
                            item_index=item_idx,
                        )
                    )
                    if paint_colors is None:
                        used_extruders.add(extruder)
                    else:
                        has_unpainted = False
                        for code in paint_colors:
                            if code is None:
                                has_unpainted = True
                            else:
                                states = decode_paint_states(code)
                                if not states:
                                    has_unpainted = True
                                else:
                                    used_extruders.update(states)
                        if has_unpainted:
                            used_extruders.add(extruder)

            for comp_oid, comp_path, comp_tf in obj["components"]:
                visit(
                    comp_path or entry_path,
                    comp_oid,
                    transform @ comp_tf,
                    obj_settings,
                    part_id if part_id is not None else comp_oid,
                    depth + 1,
                    item_idx,
                    acc,
                )

        for item_idx, (oid, item_tf) in enumerate(root_part["build"]):
            item_meshes: list[trimesh.Trimesh] = []
            visit(root_path, oid, unit_matrix @ item_tf, settings.get(oid), None, 0, item_idx, item_meshes)
            if len(item_meshes) == 1:
                out_parts.append(item_meshes[0])
            elif len(item_meshes) > 1:
                out_parts.append(trimesh.util.concatenate(item_meshes))

        valid_parts = [m for m in out_parts if isinstance(m, trimesh.Trimesh) and len(m.faces) >= 4]
        return valid_parts, submeshes, sorted(used_extruders)


def _load_3mf(path: Path) -> list[trimesh.Trimesh]:
    parts, _, _ = load_3mf_scene(path)
    return parts


def export_multicolor_3mf(
    submeshes: list[ThreeMfSubmesh],
    rotation_deg: list[float] | None,
    scale: float,
    slot_map: dict[int, int],
    out_path: Path,
) -> None:
    """
    Transform all printable submeshes together, rest on Z = 0, remap extruders & `paint_color` tightly
    to `1..K`, and emit a clean Bambu-compatible `.3mf` without inherited `project_settings.config`.
    """
    if not submeshes:
        raise ValueError("No printable submeshes")
    rot_mat = np.eye(3, dtype=np.float64)
    if rotation_deg:
        rx, ry, rz = (np.radians(float(a)) for a in rotation_deg)
        rot_mat = trimesh.transformations.euler_matrix(rx, ry, rz, "sxyz")[:3, :3]

    transformed_verts: list[np.ndarray] = []
    min_corner = np.array([np.inf, np.inf, np.inf], dtype=np.float64)
    for sub in submeshes:
        v = sub.vertices @ rot_mat.T
        if scale != 1.0:
            v = v * scale
        transformed_verts.append(v)
        min_corner = np.minimum(min_corner, v.min(axis=0))

    obj_xml_parts: list[str] = []
    part_settings_xml: list[str] = []
    component_xml: list[str] = []

    for idx, (sub, verts) in enumerate(zip(submeshes, transformed_verts), start=1):
        shifted = verts - min_corner
        mapped_ext = slot_map.get(sub.extruder, 1)
        v_xml = "".join(f'<vertex x="{x:.6f}" y="{y:.6f}" z="{z:.6f}"/>' for x, y, z in shifted)
        if sub.paint_colors is None:
            t_xml = "".join(f'<triangle v1="{a}" v2="{b}" v3="{c}"/>' for a, b, c in sub.faces)
        else:
            rows: list[str] = []
            for (a, b, c), code in zip(sub.faces, sub.paint_colors):
                if code:
                    mapped = remap_paint_code(code, slot_map)
                    pc = f' paint_color="{mapped}"' if mapped else ""
                else:
                    pc = ""
                rows.append(f'<triangle v1="{a}" v2="{b}" v3="{c}"{pc}/>')
            t_xml = "".join(rows)
        obj_xml_parts.append(
            f'<object id="{idx}" type="model"><mesh><vertices>{v_xml}</vertices><triangles>{t_xml}</triangles></mesh></object>'
        )
        part_settings_xml.append(
            f'<part id="{idx}" subtype="normal_part"><metadata key="extruder" value="{mapped_ext}"/></part>'
        )
        component_xml.append(f'<component objectid="{idx}" transform="1 0 0 0 1 0 0 0 1 0 0 0"/>')

    if len(submeshes) == 1:
        root_id = "1"
        extra_obj = ""
        first_ext = slot_map.get(submeshes[0].extruder, 1)
        settings_body = (
            f'<object id="1"><metadata key="extruder" value="{first_ext}"/>'
            f'<part id="1" subtype="normal_part"><metadata key="extruder" value="{first_ext}"/></part></object>'
        )
    else:
        root_id = str(len(submeshes) + 1)
        extra_obj = f'<object id="{root_id}" type="model"><components>{"".join(component_xml)}</components></object>'
        settings_body = f'<object id="{root_id}">{"".join(part_settings_xml)}</object>'

    model_xml = (
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<model unit="millimeter" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" '
        'xmlns:BambuStudio="http://schemas.bambulab.com/package/2021">'
        '<metadata name="BambuStudio:3mfVersion">1</metadata>'
        f'<resources>{"".join(obj_xml_parts)}{extra_obj}</resources>'
        f'<build><item objectid="{root_id}" transform="1 0 0 0 1 0 0 0 1 0 0 0"/></build>'
        "</model>"
    )
    settings_xml = f'<?xml version="1.0" encoding="UTF-8"?><config>{settings_body}</config>'
    rels_xml = (
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Target="/3D/3dmodel.model" Id="rel-1" '
        'Type="http://schemas.microsoft.com/3dmanufacturing/2015/02/3dmodel"/>'
        "</Relationships>"
    )
    ct_xml = (
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>'
        "</Types>"
    )
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(out_path, "w", compression=zipfile.ZIP_DEFLATED) as zout:
        zout.writestr("[Content_Types].xml", ct_xml)
        zout.writestr("_rels/.rels", rels_xml)
        zout.writestr("3D/3dmodel.model", model_xml)
        zout.writestr("Metadata/model_settings.config", settings_xml)


def load_parts(path: Path) -> tuple[list[trimesh.Trimesh], Check]:
    """Load STL/3MF/OBJ; a multi-object scene gives one mesh per object, in scene coordinates."""
    def reject(message: str) -> tuple[list[trimesh.Trimesh], Check]:
        return [], make_check("file_valid", "REJECT", message)

    ext = path.suffix.lower()
    if ext not in SUPPORTED_EXTENSIONS:
        return reject("Format file tidak didukung. Gunakan STL, 3MF, atau OBJ.")
    if path.stat().st_size > MAX_FILE_BYTES:
        return reject("File melebihi batas 100 MB.")
    if ext == ".3mf" and (problem := archive_problem(path)):
        return reject(problem)
    try:
        if ext == ".3mf":
            parts = _load_3mf(path)
        else:
            loaded = trimesh.load(path, file_type=ext[1:], process=True, force=None)
            meshes = loaded.dump() if isinstance(loaded, trimesh.Scene) else [loaded]
            parts = [m for m in meshes if isinstance(m, trimesh.Trimesh) and len(m.faces) >= 4]
    except Exception:
        return reject("File tidak bisa dibaca sebagai model 3D.")
    if not parts:
        return reject("File tidak berisi geometri mesh yang valid.")
    return parts, make_check("file_valid", "PASS", "File terbaca.", part_count=len(parts))


def orient(mesh: trimesh.Trimesh, rotation_deg: list[float] | None, scale: float) -> trimesh.Trimesh:
    """Rotate (XYZ degrees) and scale about the file origin, so a scene keeps its layout."""
    out = mesh.copy()
    if rotation_deg:
        rx, ry, rz = (np.radians(float(a)) for a in rotation_deg)
        out.apply_transform(trimesh.transformations.euler_matrix(rx, ry, rz, "sxyz"))
    if scale != 1.0:
        out.apply_scale(scale)
    return out


def rest_on_bed(mesh: trimesh.Trimesh) -> trimesh.Trimesh:
    """Translate so the bounding box starts at the origin (min Z = 0)."""
    out = mesh.copy()
    out.apply_translation(-out.bounds[0])
    return out


def merge(meshes: list[trimesh.Trimesh]) -> trimesh.Trimesh:
    """One plate from every object, at their positions relative to each other."""
    return rest_on_bed(meshes[0] if len(meshes) == 1 else trimesh.util.concatenate(meshes))


def repair(mesh: trimesh.Trimesh) -> tuple[trimesh.Trimesh, Check, bool]:
    if mesh.is_watertight and mesh.is_winding_consistent:
        return mesh, make_check("mesh_health", "PASS", "Mesh tertutup dan normal konsisten."), False
    fixed = mesh.copy()
    trimesh.repair.fix_winding(fixed)
    trimesh.repair.fill_holes(fixed)
    trimesh.repair.fix_normals(fixed)
    if not fixed.is_watertight:
        try:
            import manifold3d

            m = manifold3d.Manifold(
                manifold3d.Mesh(
                    vert_properties=np.asarray(fixed.vertices, dtype=np.float32),
                    tri_verts=np.asarray(fixed.faces, dtype=np.uint32),
                )
            )
            if m.status() == manifold3d.Error.NoError and m.num_tri() >= 4:
                out = m.to_mesh()
                candidate = trimesh.Trimesh(out.vert_properties[:, :3], out.tri_verts, process=True)
                original = abs(float(mesh.volume)) if mesh.is_volume else 0.0
                if candidate.is_watertight and (
                    original == 0 or abs(abs(candidate.volume) - original) / original <= 0.10
                ):
                    fixed = candidate
        except Exception:
            pass
    if fixed.is_watertight:
        return fixed, make_check("mesh_health", "WARN", "Mesh diperbaiki otomatis (lubang atau normal)."), True
    return mesh, make_check("mesh_health", "MANUAL_REVIEW", "Mesh tidak tertutup dan tidak bisa diperbaiki otomatis."), False


def effective_volumes(
    build_volume: list[float], margin_mm: float, usable: list[list[float]] | None
) -> list[list[float]]:
    """PRD §5 rule (256 − 6 = 250 mm) as an upper bound on each of the printer's real usable volumes."""
    prd = np.maximum(np.asarray(build_volume, dtype=float) - margin_mm, 1.0)
    if not usable:
        return [[float(x) for x in prd]]
    return [[float(x) for x in np.minimum(prd, np.maximum(np.asarray(u, dtype=float), 1.0))] for u in usable]


def check_dimensions(mesh: trimesh.Trimesh, effective_mm: list[list[float]]) -> Check:
    """PASS when the plate fits one usable volume as placed; otherwise reorientation, then scale."""
    extents = np.asarray(mesh.extents, dtype=float)
    volumes = [np.asarray(v, dtype=float) for v in effective_mm]

    def base(effective: np.ndarray) -> dict[str, Any]:
        return {
            "dimensions_mm": [round(float(x), 2) for x in extents],
            "effective_build_volume_mm": [round(float(x), 2) for x in effective],
            "effective_build_volumes_mm": [[round(float(x), 2) for x in v] for v in volumes],
        }

    fits = next((v for v in volumes if np.all(extents <= v + 1e-6)), None)
    if fits is not None:
        return make_check("dimensions_vs_printer", "PASS", "Model muat di area cetak.",
                          needs_scale=False, requires_reorientation=False, **base(fits))  # fmt: skip
    # trimesh's cached bounding_box_oriented misses rotated flat parts; oriented_bounds does not.
    obb = np.sort(np.asarray(trimesh.bounds.oriented_bounds(mesh)[1], dtype=float))
    turned = next(
        (v for v in volumes if np.all(np.sort(extents) <= np.sort(v) + 1e-6) or np.all(obb <= np.sort(v) + 1e-6)),
        None,
    )
    if turned is not None:
        return make_check(
            "dimensions_vs_printer", "WARN", "Model muat bila diputar; ubah orientasi sebelum slicing.",
            needs_scale=False, requires_reorientation=True, **base(turned),
        )  # fmt: skip
    best = obb if obb.max() < extents.max() else np.sort(extents)
    scales = [float(np.min(np.sort(v) / np.maximum(best, 1e-6))) for v in volumes]
    effective = volumes[int(np.argmax(scales))]
    max_scale = float(np.floor(max(scales) * 10_000) / 10_000)
    if max_scale < 0.05:
        return make_check(
            "dimensions_vs_printer", "MANUAL_REVIEW", "Model jauh melebihi area cetak; perlu ditinjau (opsi dipotong).",
            needs_scale=True, requires_reorientation=False, max_scale=max_scale, **base(effective),
        )  # fmt: skip
    eff = " × ".join(str(int(x)) for x in effective)
    return make_check(
        "dimensions_vs_printer", "WARN",
        f"Model melebihi area cetak efektif {eff} mm. Skala maksimal agar muat: {max_scale * 100:.2f} %.",
        needs_scale=True, requires_reorientation=False, max_scale=max_scale, **base(effective),
    )  # fmt: skip


def check_units(mesh: trimesh.Trimesh) -> Check:
    largest = float(np.max(mesh.extents))
    if largest < 5.0:
        return make_check("unit_suspect", "WARN", "Model sangat kecil (< 5 mm). Satuan file mungkin cm (×10) atau inci (×25,4).",
                          max_dim_mm=round(largest, 3), suggested_scales=[10, 25.4])  # fmt: skip
    if largest > 1000.0:
        return make_check("unit_suspect", "WARN", "Model sangat besar (> 1000 mm). Satuan file mungkin mikron atau 0,1 mm.",
                          max_dim_mm=round(largest, 3), suggested_scales=[0.1])  # fmt: skip
    return make_check("unit_suspect", "PASS", "Ukuran model wajar.", max_dim_mm=round(largest, 3))


def check_detail(mesh: trimesh.Trimesh, nozzle_mm: float) -> Check:
    """Rule of thumb: walls or features under ~2 × nozzle may not print (sampled inward rays)."""
    threshold = round(2.0 * nozzle_mm, 3)
    thinnest = float(np.min(mesh.extents))
    thin_ratio = 0.0
    try:
        n = min(64, len(mesh.faces))
        idx = np.linspace(0, len(mesh.faces) - 1, num=n, dtype=int)
        normals = mesh.face_normals[idx]
        origins = mesh.triangles_center[idx] - normals * 1e-4
        hits, ray_idx, _ = mesh.ray.intersects_location(origins, -normals, multiple_hits=False)
        if len(hits):
            dists = np.linalg.norm(hits - origins[ray_idx], axis=1)
            dists = dists[dists > 0.01]
            if len(dists) >= 5:
                thin_ratio = float(np.mean(dists < threshold))
                thinnest = min(thinnest, float(np.percentile(dists, 10)))
    except Exception:
        pass
    details = {"nozzle_mm": nozzle_mm, "min_recommended_feature_mm": threshold, "estimated_min_thickness_mm": round(thinnest, 2)}
    if float(np.min(mesh.extents)) < threshold or (thin_ratio >= 0.15 and thinnest < threshold):
        return make_check("detail_vs_nozzle", "WARN",
                          f"Ada dinding atau detail tipis (±{thinnest:.2f} mm) di bawah {threshold} mm untuk nozzle {nozzle_mm} mm.",
                          **details)  # fmt: skip
    return make_check("detail_vs_nozzle", "PASS", f"Detail aman untuk nozzle {nozzle_mm} mm.", **details)


def check_material(material: str, supported: list[str], enclosure: bool) -> Check:
    code = material.strip().upper()
    if code not in {m.upper() for m in supported}:
        return make_check("material_vs_printer", "REJECT", f"Material {material} tidak didukung printer.", material=code)
    if code in ENCLOSURE_MATERIALS and not enclosure:
        return make_check("material_vs_printer", "REJECT", f"{code} butuh ruang cetak tertutup.", material=code)
    return make_check("material_vs_printer", "PASS", f"Material {code} didukung.", material=code)


def export_preview_glb(src: Path, out_path: Path, max_faces: int = 40_000) -> dict[str, Any]:
    """Builds a centred, lightweight binary .glb preview mesh for catalog 3D inspection."""
    parts, file_check = load_parts(src)
    if file_check["status"] == "REJECT" or not parts:
        raise ValueError(str(file_check.get("message") or "Model tidak bisa dibaca untuk preview."))
    plate = merge(parts)
    bounds = plate.bounds
    center_xy = (bounds[0][:2] + bounds[1][:2]) / 2.0
    plate.apply_translation([-float(center_xy[0]), -float(center_xy[1]), -float(bounds[0][2])])
    if len(plate.faces) > max_faces and hasattr(plate, "simplify_quadric_decimation"):
        try:
            plate = plate.simplify_quadric_decimation(face_count=max_faces)
        except Exception:
            pass
    out_path.parent.mkdir(parents=True, exist_ok=True)
    plate.export(out_path, file_type="glb")
    return {
        "output_path": str(out_path),
        "face_count": int(len(plate.faces)),
        "dims_mm": [round(float(x), 3) for x in plate.extents],
    }
