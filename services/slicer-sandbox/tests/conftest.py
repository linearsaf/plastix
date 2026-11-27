from __future__ import annotations

from pathlib import Path

import pytest
import trimesh


def write_mesh(mesh: trimesh.Trimesh, path: Path) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    mesh.export(path)
    return path


@pytest.fixture
def jobs_dir(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """A private SLICER_JOBS_DIR so path checks can be exercised without the real volume."""
    root = tmp_path / "jobs"
    root.mkdir()
    monkeypatch.setenv("SLICER_JOBS_DIR", str(root))
    return root


@pytest.fixture
def cube_stl(jobs_dir: Path) -> Path:
    return write_mesh(trimesh.creation.box(extents=(20, 20, 20)), jobs_dir / "job1" / "cube.stl")


@pytest.fixture
def heavy_stl(jobs_dir: Path) -> Path:
    """Dense sphere that takes Bambu Studio well over a second to slice."""
    sphere = trimesh.creation.icosphere(subdivisions=6, radius=60)
    sphere.apply_translation((0, 0, 60))
    return write_mesh(sphere, jobs_dir / "heavy" / "sphere.stl")
