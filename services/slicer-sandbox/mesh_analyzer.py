"""Model checks from PRD §5 (file, mesh health, dimensions, detail vs nozzle, material) on trimesh."""

from __future__ import annotations

import zipfile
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
STATUS_RANK = {"PASS": 0, "WARN": 1, "MANUAL_REVIEW": 2, "REJECT": 3}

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
        loaded = trimesh.load(path, file_type=ext[1:], process=True, force=None)
    except Exception:
        return reject("File tidak bisa dibaca sebagai model 3D.")
    meshes = loaded.dump() if isinstance(loaded, trimesh.Scene) else [loaded]
    parts = [m for m in meshes if isinstance(m, trimesh.Trimesh) and len(m.faces) >= 4]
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
