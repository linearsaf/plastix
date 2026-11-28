"""`assess_and_slice`: PRD §5 checks, then slice every object of the upload as one plate."""

from __future__ import annotations

import math
import time
from collections.abc import Callable
from pathlib import Path
from typing import Any

import numpy as np
import trimesh

from bambu_runner import ProfileNotFound, printer_usable_volumes, profile_version, run_bambu_slice
from mesh_analyzer import (
    MAX_AMS_SLOTS,
    MULTI_COLOR_MATERIALS,
    Check,
    ThreeMfSubmesh,
    archive_problem,
    check_detail,
    check_dimensions,
    check_material,
    check_units,
    effective_volumes,
    export_multicolor_3mf,
    load_3mf_scene,
    load_parts,
    make_check,
    merge,
    orient,
    repair,
    worst,
)

DEFAULT_MATERIALS = ["PLA", "PETG", "ABS", "ASA", "TPU"]
PLATE_NAME = "plate"


def _skip_reason(dims: dict[str, Any]) -> str | None:
    details = dims["details"]
    return dims["message"] if details.get("needs_scale") or details.get("requires_reorientation") else None


def _usable_volumes(nozzle_mm: float) -> list[list[float]] | None:
    try:
        return printer_usable_volumes(nozzle_mm)
    except ProfileNotFound:
        return None  # no machine profile: the PRD rule alone applies, the slicer still has the last word


def _record(checks: list[Check], check: Check, index: int) -> None:
    """Per-object checks are reported once per code: the worst object wins."""
    tagged = {**check, "details": {**check["details"], "part_index": index}}
    existing = next((i for i, c in enumerate(checks) if c["code"] == check["code"]), None)
    if existing is None:
        checks.append(tagged)
    elif worst([checks[existing]["status"], check["status"]]) != checks[existing]["status"]:
        checks[existing] = tagged


def assess_and_slice(req: dict[str, Any], resolve_path: Callable[[str], Path]) -> dict[str, Any]:
    started = time.monotonic()
    src = resolve_path(req["input_path"])
    out_dir = resolve_path(req["output_dir"])
    nozzle = float(req.get("nozzle_mm", 0.4))
    material = str(req.get("material", "PLA"))
    rotation = req.get("rotation_deg")
    scale = float(req.get("scale_factor", 1.0))
    supports_multi = bool(req.get("supports_multi_color", material.upper() in MULTI_COLOR_MATERIALS))

    submeshes: list[ThreeMfSubmesh] = []
    used_extruders: list[int] = []
    if src.suffix.lower() == ".3mf":
        meshes, file_check = load_parts(src)
        if file_check["status"] != "REJECT" and not archive_problem(src):
            try:
                _, submeshes, used_extruders = load_3mf_scene(src)
            except Exception:
                submeshes, used_extruders = [], []
    else:
        meshes, file_check = load_parts(src)
    checks = [file_check, check_material(material, req.get("supported_materials", DEFAULT_MATERIALS),
                                         bool(req.get("enclosure", True)))]  # fmt: skip
    if file_check["status"] == "REJECT":
        return {"overall_status": "REJECT", "analysis": {"status": "REJECT", "checks": checks, "parts": []}, "slices": []}
    if len(used_extruders) > MAX_AMS_SLOTS:
        slot_reject = make_check(
            "multicolor_slots",
            "REJECT",
            f"Model memakai {len(used_extruders)} warna (maksimal {MAX_AMS_SLOTS} slot AMS).",
            slot_count=len(used_extruders),
            max_slots=MAX_AMS_SLOTS,
        )
        checks.append(slot_reject)
        return {"overall_status": "REJECT", "analysis": {"status": "REJECT", "checks": checks, "parts": []}, "slices": []}

    # Rotation and scale apply to the whole scene, so the objects keep their 3MF layout.
    parts: list[dict[str, Any]] = []
    repaired_meshes = []
    blocked: str | None = None
    for index, raw in enumerate(meshes):
        mesh, health, repaired = repair(orient(raw, rotation, scale))
        part_checks = [health, check_detail(mesh, nozzle)]
        for c in part_checks:
            _record(checks, c, index)
        parts.append({
            "part_index": index,
            "part_name": f"part_{index:03d}",
            "dims_mm": [round(float(x), 3) for x in mesh.extents],
            "volume_cm3": round(abs(float(mesh.volume)) / 1000.0, 3) if mesh.is_volume else None,
            "face_count": int(len(mesh.faces)),
            "is_repaired": repaired,
            "status": worst([c["status"] for c in part_checks]),
        })  # fmt: skip
        if health["status"] == "MANUAL_REVIEW" and blocked is None:
            blocked = health["message"]
        repaired_meshes.append(mesh)

    plate = merge(repaired_meshes)
    effective = effective_volumes(
        req.get("build_volume_mm", [256, 256, 256]), float(req.get("safety_margin_mm", 6)), _usable_volumes(nozzle)
    )
    dims = check_dimensions(plate, effective)
    checks += [dims, check_units(plate)]

    analysis_status = worst([c["status"] for c in checks])
    analysis = {"status": analysis_status, "checks": checks, "parts": parts}
    if analysis_status == "REJECT":
        return {"overall_status": "REJECT", "analysis": analysis, "slices": []}
    reason = _skip_reason(dims) or blocked
    if reason:
        return {"overall_status": analysis_status, "analysis": analysis,
                "slices": [{"part_index": 0, "status": "SKIPPED", "reason": reason}]}  # fmt: skip

    plate_dir = out_dir / "parts"
    plate_dir.mkdir(parents=True, exist_ok=True)
    use_multicolor = src.suffix.lower() == ".3mf" and len(used_extruders) > 1 and supports_multi and len(submeshes) > 0
    slot_count = len(used_extruders) if use_multicolor else 1
    if use_multicolor:
        slot_map = {ext_id: i + 1 for i, ext_id in enumerate(used_extruders)}
        path = plate_dir / f"{PLATE_NAME}.3mf"
        if any(sub.paint_colors is not None for sub in submeshes):
            export_multicolor_3mf(submeshes, rotation, scale, slot_map, path)
        else:
            repaired_subs: list[ThreeMfSubmesh] = []
            for sub in submeshes:
                raw_sub = trimesh.Trimesh(vertices=sub.vertices, faces=sub.faces, process=True)
                fixed_sub, _, _ = repair(orient(raw_sub, rotation, scale))
                repaired_subs.append(
                    ThreeMfSubmesh(
                        vertices=np.asarray(fixed_sub.vertices, dtype=np.float64),
                        faces=np.asarray(fixed_sub.faces, dtype=np.int64),
                        extruder=sub.extruder,
                        paint_colors=None,
                        item_index=sub.item_index,
                    )
                )
            export_multicolor_3mf(repaired_subs, None, 1.0, slot_map, path)
    else:
        path = plate_dir / f"{PLATE_NAME}.stl"
        plate.export(path, file_type="stl")

    # timeout_seconds is the budget for the whole request (checks included), so the worker can bound it end to end.
    budget = float(req.get("timeout_seconds", 300))
    remaining = budget - (time.monotonic() - started)
    if remaining <= 0:
        result: dict[str, Any] = {
            "status": "MANUAL_REVIEW",
            "error": f"Slicing melebihi batas waktu {int(budget)} detik.",
            "profile_version": profile_version(),
        }
    else:
        result = run_bambu_slice(
            path,
            out_dir / "slices" / PLATE_NAME,
            nozzle_mm=nozzle,
            material=material,
            preset=str(req.get("preset", "standar")),
            slot_count=slot_count,
            timeout_seconds=max(1, math.ceil(remaining)),
        )
    return {
        "overall_status": worst([analysis_status, result["status"]]),
        "analysis": analysis,
        "slices": [{"part_index": 0, **result}],
    }
