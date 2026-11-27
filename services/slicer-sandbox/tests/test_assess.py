from __future__ import annotations

import zipfile
from pathlib import Path
from typing import Any

import numpy as np
import pytest
import trimesh

from assess import assess_and_slice
from runner import inside_jobs, respond
from tests.conftest import write_mesh


def run(path: Path, **overrides: Any) -> dict[str, Any]:
    req = {
        "input_path": str(path),
        "output_dir": str(path.parent / "out"),
        "nozzle_mm": 0.4,
        "material": "PLA",
        "preset": "standar",
        "scale_factor": 1.0,
        "rotation_deg": None,
        "build_volume_mm": [256, 256, 256],
        "safety_margin_mm": 6,
        "timeout_seconds": 120,
        **overrides,
    }
    return assess_and_slice(req, inside_jobs)


def check(res: dict[str, Any], code: str) -> dict[str, Any]:
    return next(c for c in res["analysis"]["checks"] if c["code"] == code)


def box(jobs_dir: Path, name: str, extents: tuple[float, float, float]) -> Path:
    mesh = trimesh.creation.box(extents=extents)
    return write_mesh(mesh, jobs_dir / name / f"{name}.stl")


def test_cube_at_exact_usable_size_passes_the_dimension_check(jobs_dir: Path) -> None:
    # PRD rule: 256 - 6 = 250 mm. The real bed is smaller (exclusion corner, brim), so the slicer
    # refuses it and check 6 sends it to manual review with a readable reason.
    res = run(box(jobs_dir, "fit", (250, 250, 250)), preset="cepat")
    assert check(res, "dimensions_vs_printer")["status"] == "PASS"
    assert res["slices"][0]["status"] == "MANUAL_REVIEW"
    assert "area cetak nyata" in res["slices"][0]["error"]
    assert res["overall_status"] == "MANUAL_REVIEW"


def test_large_cube_inside_the_real_bed_slices(jobs_dir: Path) -> None:
    res = run(box(jobs_dir, "big", (200, 200, 200)), preset="cepat")
    assert res["slices"][0]["status"] == "PASS"


def test_cube_just_over_recommends_scale(jobs_dir: Path) -> None:
    res = run(box(jobs_dir, "over", (250.1, 40, 40)))
    dims = check(res, "dimensions_vs_printer")
    assert dims["status"] == "WARN"
    assert dims["details"]["needs_scale"] is True
    assert 0.99 <= dims["details"]["max_scale"] < 1.0
    assert res["slices"] == [{"part_index": 0, "status": "SKIPPED", "reason": dims["message"]}]
    assert res["overall_status"] == "WARN"


def test_part_that_fits_only_when_turned_back_asks_for_reorientation(jobs_dir: Path) -> None:
    # A 240 mm plate turned 45 degrees spans 339 mm on the bed, but fits once turned back.
    res = run(box(jobs_dir, "diag", (240, 240, 10)), rotation_deg=[0, 0, 45])
    dims = check(res, "dimensions_vs_printer")
    assert dims["status"] == "WARN"
    assert dims["details"]["requires_reorientation"] is True
    assert dims["details"]["needs_scale"] is False
    assert res["slices"][0]["status"] == "SKIPPED"


def test_tiny_model_flags_unit_suspect(jobs_dir: Path) -> None:
    res = run(box(jobs_dir, "tiny", (2, 2, 2)))
    unit = check(res, "unit_suspect")
    assert unit["status"] == "WARN"
    assert unit["details"]["suggested_scales"] == [10, 25.4]


def test_non_manifold_is_repaired_or_manual_review(jobs_dir: Path) -> None:
    mesh = trimesh.creation.box(extents=(20, 20, 20))
    mesh.update_faces(np.arange(len(mesh.faces)) != 0)  # punch a hole
    res = run(write_mesh(mesh, jobs_dir / "holey" / "holey.stl"))
    health = check(res, "mesh_health")
    part = res["analysis"]["parts"][0]
    assert (part["is_repaired"] and health["status"] in ("PASS", "WARN")) or health["status"] == "MANUAL_REVIEW"


def test_corrupt_stl_rejected(jobs_dir: Path) -> None:
    path = jobs_dir / "bad" / "bad.stl"
    path.parent.mkdir()
    path.write_bytes(b"solid nonsense\nthis is not a mesh\n" * 10)
    res = run(path)
    assert res["overall_status"] == "REJECT"
    assert check(res, "file_valid")["status"] == "REJECT"
    assert res["slices"] == []


def test_unsupported_extension_rejected(jobs_dir: Path) -> None:
    path = jobs_dir / "x" / "model.step"
    path.parent.mkdir()
    path.write_text("ISO-10303-21;")
    assert run(path)["overall_status"] == "REJECT"


def test_thin_wall_warns_for_nozzle(jobs_dir: Path) -> None:
    res = run(box(jobs_dir, "thin", (30, 30, 0.5)))
    detail = check(res, "detail_vs_nozzle")
    assert detail["status"] == "WARN"
    assert detail["details"]["min_recommended_feature_mm"] == 0.8


def test_material_not_on_printer_rejected(jobs_dir: Path) -> None:
    res = run(box(jobs_dir, "nylon", (20, 20, 20)), material="PA")
    assert check(res, "material_vs_printer")["status"] == "REJECT"
    assert res["overall_status"] == "REJECT"


def _zip(path: Path, entries: dict[str, bytes]) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for name, data in entries.items():
            zf.writestr(name, data)
    return path


def test_3mf_with_traversal_entry_rejected(jobs_dir: Path) -> None:
    path = _zip(jobs_dir / "trav" / "evil.3mf", {"../../escape.txt": b"x", "3D/3dmodel.model": b"<model/>"})
    res = run(path)
    assert res["overall_status"] == "REJECT"
    assert not (jobs_dir / "escape.txt").exists() and not (jobs_dir.parent / "escape.txt").exists()


def test_3mf_zip_bomb_rejected(jobs_dir: Path) -> None:
    path = _zip(jobs_dir / "bomb" / "bomb.3mf", {"3D/3dmodel.model": b"\0" * (50 * 1024 * 1024)})
    res = run(path)
    assert res["overall_status"] == "REJECT"
    assert "arsip" in check(res, "file_valid")["message"].lower()


def test_multi_object_3mf_split_into_parts(jobs_dir: Path) -> None:
    scene = trimesh.Scene()
    scene.add_geometry(trimesh.creation.box(extents=(20, 20, 20)), node_name="a")
    other = trimesh.creation.box(extents=(10, 30, 5))
    other.apply_translation((60, 0, 0))
    scene.add_geometry(other, node_name="b")
    path = jobs_dir / "multi" / "multi.3mf"
    path.parent.mkdir()
    scene.export(path)
    res = run(path)
    assert len(res["analysis"]["parts"]) == 2
    assert [s["part_index"] for s in res["slices"]] == [0, 1]
    assert all(s["status"] == "PASS" for s in res["slices"])


def test_rotation_applied_before_slicing(jobs_dir: Path) -> None:
    path = box(jobs_dir, "bar", (100, 20, 10))
    flat = run(path)
    upright = run(path, rotation_deg=[0, 90, 0], output_dir=str(path.parent / "up"))
    assert flat["analysis"]["parts"][0]["dims_mm"] == pytest.approx([100, 20, 10], abs=0.01)
    assert upright["analysis"]["parts"][0]["dims_mm"] == pytest.approx([10, 20, 100], abs=0.01)
    assert upright["slices"][0]["layer_count"] > flat["slices"][0]["layer_count"] * 5


def test_scale_factor_applied(jobs_dir: Path) -> None:
    res = run(box(jobs_dir, "half", (40, 20, 10)), scale_factor=0.5)
    assert res["analysis"]["parts"][0]["dims_mm"] == pytest.approx([20, 10, 5], abs=0.01)


def test_paths_outside_jobs_dir_rejected(jobs_dir: Path) -> None:
    import json

    reply = json.loads(
        respond(json.dumps({"action": "assess_and_slice", "input_path": "/etc/passwd", "output_dir": str(jobs_dir)}))
    )
    assert reply["ok"] is False
    assert "di luar" in reply["error"]


def test_timeout_budget_is_shared_across_parts(jobs_dir: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    import assess

    clock = [1000.0]
    given: list[int] = []

    def fake_slice(path: Path, out: Path, **kw: Any) -> dict[str, Any]:
        given.append(kw["timeout_seconds"])
        clock[0] += 10  # every part costs 10 s
        return {"status": "PASS", "profile_version": "v", "weight_grams": 1.0, "print_time_seconds": 60}

    monkeypatch.setattr(assess, "run_bambu_slice", fake_slice)
    monkeypatch.setattr(assess.time, "monotonic", lambda: clock[0])
    scene = trimesh.Scene()
    for i in range(4):
        part = trimesh.creation.box(extents=(20, 20, 20))
        part.apply_translation((i * 40, 0, 0))
        scene.add_geometry(part, node_name=f"p{i}")
    path = jobs_dir / "budget" / "budget.3mf"
    path.parent.mkdir()
    scene.export(path)
    res = run(path, timeout_seconds=25)
    assert given == [25, 15, 5]
    assert [s["status"] for s in res["slices"]] == ["PASS", "PASS", "PASS", "MANUAL_REVIEW"]
    assert "batas waktu" in res["slices"][3]["error"]
