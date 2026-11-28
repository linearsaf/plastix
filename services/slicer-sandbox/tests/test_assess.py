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


def test_cube_at_prd_usable_size_is_scaled_to_the_real_bed(jobs_dir: Path) -> None:
    # PRD rule: 256 - 6 = 250 mm, but the real P1S bed is smaller (18 x 28 mm exclusion corner,
    # 5 mm brim), so the dimension check asks for a scale instead of letting the slicer refuse it.
    res = run(box(jobs_dir, "fit", (250, 250, 250)), preset="cepat")
    dims = check(res, "dimensions_vs_printer")
    assert dims["status"] == "WARN"
    assert dims["details"]["needs_scale"] is True
    assert dims["details"]["max_scale"] < 1.0
    assert res["slices"] == [{"part_index": 0, "status": "SKIPPED", "reason": dims["message"]}]


def test_effective_volumes_are_the_real_printable_area(jobs_dir: Path) -> None:
    # 256 x 256 bed minus the 18 x 28 corner leaves 238 x 256 beside it and 256 x 228 above it;
    # minus a 5 mm brim per side -> 228 x 246 and 246 x 218. Height 250 = min(printable_height, PRD 256 - 6).
    res = run(box(jobs_dir, "eff", (20, 20, 20)))
    details = check(res, "dimensions_vs_printer")["details"]
    assert details["effective_build_volumes_mm"] == [[228, 246, 250], [246, 218, 250]]
    assert details["effective_build_volume_mm"] == [228, 246, 250]


def test_wide_flat_part_fits_above_the_exclusion_corner_and_slices(jobs_dir: Path) -> None:
    res = run(box(jobs_dir, "wide", (240, 200, 10)), preset="cepat")
    dims = check(res, "dimensions_vs_printer")
    assert dims["status"] == "PASS"
    assert dims["details"]["effective_build_volume_mm"] == [246, 218, 250]
    assert res["slices"][0]["status"] == "PASS", res["slices"][0]


def test_part_that_fits_neither_rectangle_as_placed_asks_for_reorientation(jobs_dir: Path) -> None:
    # 240 x 220: too wide for 228 x 246, too deep for 246 x 218, but 220 x 240 fits the first.
    res = run(box(jobs_dir, "turn", (240, 220, 10)))
    dims = check(res, "dimensions_vs_printer")
    assert dims["status"] == "WARN"
    assert dims["details"]["requires_reorientation"] is True
    assert dims["details"]["needs_scale"] is False
    assert res["slices"][0]["status"] == "SKIPPED"


def test_max_scale_uses_the_best_real_rectangle(jobs_dir: Path) -> None:
    # 250 mm cube: 228 / 250 = 0.912 on 228 x 246, only 218 / 250 = 0.872 on 246 x 218.
    res = run(box(jobs_dir, "sq", (250, 250, 250)))
    dims = check(res, "dimensions_vs_printer")
    assert dims["details"]["needs_scale"] is True
    assert dims["details"]["max_scale"] == pytest.approx(0.912, abs=1e-4)
    assert dims["details"]["effective_build_volume_mm"] == [228, 246, 250]
    assert "228 × 246 × 250" in dims["message"]


def test_cube_over_the_real_bed_recommends_scale(jobs_dir: Path) -> None:
    res = run(box(jobs_dir, "c240", (240, 240, 240)), preset="cepat")
    dims = check(res, "dimensions_vs_printer")
    assert dims["status"] == "WARN"
    assert dims["details"]["needs_scale"] is True
    assert dims["details"]["max_scale"] == pytest.approx(228 / 240, abs=1e-3)
    assert res["slices"][0]["status"] == "SKIPPED"


def test_footprint_at_the_real_limit_slices(jobs_dir: Path) -> None:
    res = run(box(jobs_dir, "edge", (228, 246, 2)), preset="cepat")
    assert check(res, "dimensions_vs_printer")["status"] == "PASS"
    assert res["slices"][0]["status"] == "PASS", res["slices"][0]


def test_large_cube_inside_the_real_bed_slices(jobs_dir: Path) -> None:
    res = run(box(jobs_dir, "big", (200, 200, 200)), preset="cepat")
    assert check(res, "dimensions_vs_printer")["status"] == "PASS"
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


def test_multi_object_3mf_is_sliced_as_one_plate(jobs_dir: Path) -> None:
    a = trimesh.creation.box(extents=(20, 20, 20))
    b = trimesh.creation.box(extents=(10, 30, 5))
    b.apply_translation((60, 0, 0))
    scene = trimesh.Scene()
    scene.add_geometry(a, node_name="a")
    scene.add_geometry(b, node_name="b")
    path = jobs_dir / "multi" / "multi.3mf"
    path.parent.mkdir()
    scene.export(path)
    res = run(path)
    assert len(res["analysis"]["parts"]) == 2
    assert [s["part_index"] for s in res["slices"]] == [0]
    plate = res["slices"][0]
    assert plate["status"] == "PASS"
    # The 3MF layout is kept: the plate spans both objects (60 mm apart, centres).
    assert check(res, "dimensions_vs_printer")["details"]["dimensions_mm"] == pytest.approx([75, 30, 20], abs=0.01)
    apart = [run(write_mesh(m, jobs_dir / n / f"{n}.stl"))["slices"][0]["weight_grams"] for n, m in (("ma", a), ("mb", b))]
    assert plate["weight_grams"] == pytest.approx(sum(apart), rel=0.15)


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


def test_whole_budget_goes_to_the_single_plate_slice(jobs_dir: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    import assess

    given: list[int] = []

    def fake_slice(path: Path, out: Path, **kw: Any) -> dict[str, Any]:
        given.append(kw["timeout_seconds"])
        return {"status": "PASS", "profile_version": "v", "weight_grams": 1.0, "print_time_seconds": 60}

    monkeypatch.setattr(assess, "run_bambu_slice", fake_slice)
    monkeypatch.setattr(assess.time, "monotonic", lambda: 1000.0)
    scene = trimesh.Scene()
    for i in range(4):
        part = trimesh.creation.box(extents=(20, 20, 20))
        part.apply_translation((i * 40, 0, 0))
        scene.add_geometry(part, node_name=f"p{i}")
    path = jobs_dir / "budget" / "budget.3mf"
    path.parent.mkdir()
    scene.export(path)
    res = run(path, timeout_seconds=25)
    assert given == [25]
    assert [(s["part_index"], s["status"]) for s in res["slices"]] == [(0, "PASS")]
    assert len(res["analysis"]["parts"]) == 4


def test_one_unrepairable_object_skips_the_plate(jobs_dir: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    import assess

    real_repair = assess.repair
    calls = [0]

    def flaky_repair(mesh: trimesh.Trimesh) -> Any:
        calls[0] += 1
        fixed, health, repaired = real_repair(mesh)
        if calls[0] == 2:
            health = {**health, "status": "MANUAL_REVIEW", "message": "Mesh tidak tertutup."}
        return fixed, health, repaired

    monkeypatch.setattr(assess, "repair", flaky_repair)
    scene = trimesh.Scene()
    for i in range(2):
        part = trimesh.creation.box(extents=(20, 20, 20))
        part.apply_translation((i * 40, 0, 0))
        scene.add_geometry(part, node_name=f"p{i}")
    path = jobs_dir / "flaky" / "flaky.3mf"
    path.parent.mkdir()
    scene.export(path)
    res = run(path)
    assert res["slices"] == [{"part_index": 0, "status": "SKIPPED", "reason": "Mesh tidak tertutup."}]
    assert check(res, "mesh_health")["details"]["part_index"] == 1


def test_production_3mf_ignores_negative_parts_and_keeps_model_mesh(jobs_dir: Path) -> None:
    box_mesh = trimesh.creation.box(extents=(20, 20, 20))
    v_xml = "".join(f'<vertex x="{v[0]}" y="{v[1]}" z="{v[2]}"/>' for v in box_mesh.vertices)
    t_xml = "".join(f'<triangle v1="{f[0]}" v2="{f[1]}" v3="{f[2]}"/>' for f in box_mesh.faces)
    path = _zip(
        jobs_dir / "prod" / "prod.3mf",
        {
            "_rels/.rels": b'<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2015/02/3dmodel"/></Relationships>',
            "3D/3dmodel.model": (
                b'<?xml version="1.0"?><model unit="millimeter" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06">'
                b'<resources><object id="4" type="model"><components>'
                b'<component p:path="/3D/Objects/object_3.model" objectid="1" transform="1 0 0 0 1 0 0 0 1 0 0 0"/>'
                b'<component p:path="/3D/Objects/object_3.model" objectid="2" transform="0.05 0 0 0 0.05 0 0 0 0.05 0 0 0"/>'
                b"</components></object></resources>"
                b'<build><item objectid="4" transform="1.25 0 0 0 1.25 0 0 0 1.25 0 0 0"/></build></model>'
            ),
            "3D/Objects/object_3.model": (
                '<?xml version="1.0"?><model unit="millimeter" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">'
                "<resources>"
                f'<object id="1" type="model"><mesh><vertices>{v_xml}</vertices><triangles>{t_xml}</triangles></mesh></object>'
                f'<object id="2" type="other"><mesh><vertices>{v_xml}</vertices><triangles>{t_xml}</triangles></mesh></object>'
                "</resources><build/></model>"
            ).encode(),
            "Metadata/model_settings.config": (
                b'<?xml version="1.0"?><config><object id="4">'
                b'<part id="1" subtype="normal_part"/>'
                b'<part id="2" subtype="negative_part"/>'
                b"</object></config>"
            ),
        },
    )
    res = run(path, preset="cepat")
    assert check(res, "file_valid")["status"] == "PASS"
    assert check(res, "file_valid")["details"]["part_count"] == 1
    assert check(res, "mesh_health")["status"] == "PASS"
    assert check(res, "detail_vs_nozzle")["status"] == "PASS"
    assert res["analysis"]["parts"][0]["dims_mm"] == pytest.approx([25.0, 25.0, 25.0], abs=0.01)
    assert res["slices"][0]["status"] == "PASS"


def test_paint_color_decode_and_remap() -> None:
    from mesh_analyzer import decode_paint_states, remap_paint_code

    assert decode_paint_states("8") == {2}
    assert remap_paint_code("8", {2: 1}) == "4"
    # Split triangle (1 side, children states 2 and 3): remapping {2: 1, 3: 2} preserves valid split encoding.
    assert decode_paint_states("80C1") == {2, 3}
    code = remap_paint_code("80C1", {2: 1, 3: 2})
    assert code is not None
    assert decode_paint_states(code) == {1, 2}


def test_multicolor_painted_3mf_slices_per_slot_for_pla_and_falls_back_for_tpu(jobs_dir: Path) -> None:
    box_mesh = trimesh.creation.box(extents=(20, 20, 20))
    v_xml = "".join(f'<vertex x="{v[0]}" y="{v[1]}" z="{v[2]}"/>' for v in box_mesh.vertices)
    # Two faces painted with state 2 (`paint_color="8"`), base extruder 3 -> slots {2, 3} remapped to {1, 2}.
    t_xml = "".join(
        f'<triangle v1="{f[0]}" v2="{f[1]}" v3="{f[2]}"{" paint_color=\"8\"" if i < 2 else ""}/>'
        for i, f in enumerate(box_mesh.faces)
    )
    path = _zip(
        jobs_dir / "mc_paint" / "mc.3mf",
        {
            "3D/3dmodel.model": (
                '<?xml version="1.0"?><model unit="millimeter" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">'
                f'<resources><object id="1" type="model"><mesh><vertices>{v_xml}</vertices><triangles>{t_xml}</triangles></mesh></object></resources>'
                '<build><item objectid="1"/></build></model>'
            ).encode(),
            "Metadata/model_settings.config": (
                b'<?xml version="1.0"?><config><object id="1"><metadata key="extruder" value="3"/>'
                b'<part id="1" subtype="normal_part"><metadata key="extruder" value="3"/></part></object></config>'
            ),
        },
    )
    pla = run(path, material="PLA", preset="cepat")
    assert pla["slices"][0]["status"] == "PASS", pla["slices"][0]
    assert pla["slices"][0]["slot_count"] == 2
    assert len(pla["slices"][0]["slot_weights_grams"]) == 2
    assert all(w > 0 for w in pla["slices"][0]["slot_weights_grams"])
    assert sum(pla["slices"][0]["slot_weights_grams"]) == pytest.approx(pla["slices"][0]["weight_grams"], abs=0.05)

    tpu = run(path, material="TPU", preset="standar", output_dir=str(path.parent / "out_tpu"))
    assert tpu["slices"][0]["status"] == "PASS", tpu["slices"][0]
    assert tpu["slices"][0]["slot_count"] == 1
    assert len(tpu["slices"][0]["slot_weights_grams"]) == 1


def test_multicolor_multiobject_extruders_slice_with_per_slot_weights(jobs_dir: Path) -> None:
    a = trimesh.creation.box(extents=(20, 20, 20))
    b = trimesh.creation.box(extents=(20, 20, 20))
    b.apply_translation((35, 0, 0))
    va = "".join(f'<vertex x="{v[0]}" y="{v[1]}" z="{v[2]}"/>' for v in a.vertices)
    ta = "".join(f'<triangle v1="{f[0]}" v2="{f[1]}" v3="{f[2]}"/>' for f in a.faces)
    vb = "".join(f'<vertex x="{v[0]}" y="{v[1]}" z="{v[2]}"/>' for v in b.vertices)
    tb = "".join(f'<triangle v1="{f[0]}" v2="{f[1]}" v3="{f[2]}"/>' for f in b.faces)
    path = _zip(
        jobs_dir / "mc_objs" / "two.3mf",
        {
            "3D/3dmodel.model": (
                '<?xml version="1.0"?><model unit="millimeter" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">'
                "<resources>"
                f'<object id="1" type="model"><mesh><vertices>{va}</vertices><triangles>{ta}</triangles></mesh></object>'
                f'<object id="2" type="model"><mesh><vertices>{vb}</vertices><triangles>{tb}</triangles></mesh></object>'
                "</resources>"
                '<build><item objectid="1"/><item objectid="2"/></build></model>'
            ).encode(),
            "Metadata/model_settings.config": (
                b'<?xml version="1.0"?><config>'
                b'<object id="1"><metadata key="extruder" value="1"/><part id="1" subtype="normal_part"><metadata key="extruder" value="1"/></part></object>'
                b'<object id="2"><metadata key="extruder" value="2"/><part id="2" subtype="normal_part"><metadata key="extruder" value="2"/></part></object>'
                b"</config>"
            ),
        },
    )
    res = run(path, material="PLA", preset="cepat")
    assert res["slices"][0]["status"] == "PASS", res["slices"][0]
    assert res["slices"][0]["slot_count"] == 2
    assert len(res["slices"][0]["slot_weights_grams"]) == 2
    assert all(w > 0 for w in res["slices"][0]["slot_weights_grams"])


def test_five_color_3mf_rejected(jobs_dir: Path) -> None:
    box_mesh = trimesh.creation.box(extents=(20, 20, 20))
    v_xml = "".join(f'<vertex x="{v[0]}" y="{v[1]}" z="{v[2]}"/>' for v in box_mesh.vertices)
    # Paint 4 triangles with extruders 1..4 (nibbles 4, 8, 0x0C, 0x1C) plus base extruder 5 -> 5 slots.
    paints = ["4", "8", "0C", "1C"]
    t_xml = "".join(
        f'<triangle v1="{f[0]}" v2="{f[1]}" v3="{f[2]}"{f" paint_color=\"{paints[i]}\"" if i < 4 else ""}/>'
        for i, f in enumerate(box_mesh.faces)
    )
    path = _zip(
        jobs_dir / "five" / "five.3mf",
        {
            "3D/3dmodel.model": (
                '<?xml version="1.0"?><model unit="millimeter" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">'
                f'<resources><object id="1" type="model"><mesh><vertices>{v_xml}</vertices><triangles>{t_xml}</triangles></mesh></object></resources>'
                '<build><item objectid="1"/></build></model>'
            ).encode(),
            "Metadata/model_settings.config": (
                b'<?xml version="1.0"?><config><object id="1"><metadata key="extruder" value="5"/>'
                b'<part id="1" subtype="normal_part"><metadata key="extruder" value="5"/></part></object></config>'
            ),
        },
    )
    res = run(path, material="PLA", preset="cepat")
    assert res["overall_status"] == "REJECT"
    assert check(res, "multicolor_slots")["status"] == "REJECT"


def test_make_preview_exports_valid_glb(jobs_dir: Path) -> None:
    import json

    src = box(jobs_dir, "prev", (30, 20, 10))
    out_glb = jobs_dir / "prev" / "preview.glb"
    reply = json.loads(
        respond(json.dumps({"action": "make_preview", "input_path": str(src), "output_path": str(out_glb)}))
    )
    assert reply["ok"] is True
    assert out_glb.exists()
    assert out_glb.read_bytes()[:4] == b"glTF"
    assert reply["dims_mm"] == pytest.approx([30, 20, 10], abs=0.01)
    assert reply["face_count"] >= 4
