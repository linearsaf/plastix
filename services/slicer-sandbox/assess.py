"""`assess_and_slice`: PRD §5 checks per part, then slice each part that is ready."""

from __future__ import annotations

import math
import time
from collections.abc import Callable
from pathlib import Path
from typing import Any

from bambu_runner import profile_version, run_bambu_slice
from mesh_analyzer import (
    check_detail,
    check_dimensions,
    check_material,
    check_units,
    load_parts,
    repair,
    transform,
    worst,
)

DEFAULT_MATERIALS = ["PLA", "PETG", "ABS", "ASA", "TPU"]


def _skip_reason(dims: dict[str, Any]) -> str | None:
    details = dims["details"]
    return dims["message"] if details.get("needs_scale") or details.get("requires_reorientation") else None


def assess_and_slice(req: dict[str, Any], resolve_path: Callable[[str], Path]) -> dict[str, Any]:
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

    parts: list[dict[str, Any]] = []
    slices: list[dict[str, Any]] = []
    ready: list[tuple[int, Path]] = []
    part_dir = out_dir / "parts"
    part_dir.mkdir(parents=True, exist_ok=True)
    for index, raw in enumerate(meshes):
        mesh, health, repaired = repair(transform(raw, rotation, scale))
        dims = check_dimensions(mesh, req.get("build_volume_mm", [256, 256, 256]), float(req.get("safety_margin_mm", 6)))
        part_checks = [health, dims, check_units(mesh), check_detail(mesh, nozzle)]
        # Part checks are reported once per code: the worst part wins.
        for c in part_checks:
            existing = next((x for x in checks if x["code"] == c["code"]), None)
            if existing is None:
                checks.append({**c, "details": {**c["details"], "part_index": index}})
            elif worst([existing["status"], c["status"]]) != existing["status"]:
                checks[checks.index(existing)] = {**c, "details": {**c["details"], "part_index": index}}
        parts.append({
            "part_index": index,
            "part_name": f"part_{index:03d}",
            "dims_mm": [round(float(x), 3) for x in mesh.extents],
            "volume_cm3": round(abs(float(mesh.volume)) / 1000.0, 3) if mesh.is_volume else None,
            "face_count": int(len(mesh.faces)),
            "is_repaired": repaired,
            "status": worst([c["status"] for c in part_checks]),
        })  # fmt: skip
        reason = _skip_reason(dims)
        if reason or health["status"] == "MANUAL_REVIEW":
            slices.append({"part_index": index, "status": "SKIPPED", "reason": reason or health["message"]})
            continue
        path = part_dir / f"part_{index:03d}.stl"
        mesh.export(path, file_type="stl")
        ready.append((index, path))

    analysis_status = worst([c["status"] for c in checks])
    if analysis_status == "REJECT":
        return {"overall_status": "REJECT", "analysis": {"status": "REJECT", "checks": checks, "parts": parts}, "slices": []}

    # timeout_seconds is the budget for the whole request, so the worker can bound it end to end.
    budget = float(req.get("timeout_seconds", 300))
    deadline = time.monotonic() + budget
    for index, path in ready:
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            slices.append({
                "part_index": index,
                "status": "MANUAL_REVIEW",
                "error": f"Slicing melebihi batas waktu {int(budget)} detik.",
                "profile_version": profile_version(),
            })  # fmt: skip
            continue
        result = run_bambu_slice(
            path,
            out_dir / "slices" / path.stem,
            nozzle_mm=nozzle,
            material=material,
            preset=str(req.get("preset", "standar")),
            timeout_seconds=max(1, math.ceil(remaining)),
        )
        slices.append({"part_index": index, **result})
    slices.sort(key=lambda s: s["part_index"])
    slice_statuses = [s["status"] for s in slices if s["status"] != "SKIPPED"]
    return {
        "overall_status": worst([analysis_status, *slice_statuses]),
        "analysis": {"status": analysis_status, "checks": checks, "parts": parts},
        "slices": slices,
    }
