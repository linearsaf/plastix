"""`assess_and_slice`: PRD §5 checks, then slice every object of the upload as one plate."""

from __future__ import annotations

import math
import time
from collections.abc import Callable
from pathlib import Path
from typing import Any

from bambu_runner import ProfileNotFound, printer_usable_volumes, profile_version, run_bambu_slice
from mesh_analyzer import (
    Check,
    check_detail,
    check_dimensions,
    check_material,
    check_units,
    effective_volumes,
    load_parts,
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

    meshes, file_check = load_parts(src)
    checks = [file_check, check_material(material, req.get("supported_materials", DEFAULT_MATERIALS),
                                         bool(req.get("enclosure", True)))]  # fmt: skip
    if file_check["status"] == "REJECT":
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
            timeout_seconds=max(1, math.ceil(remaining)),
        )
    return {
        "overall_status": worst([analysis_status, result["status"]]),
        "analysis": analysis,
        "slices": [{"part_index": 0, **result}],
    }
