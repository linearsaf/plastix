from __future__ import annotations

import json
import os
import socket
import subprocess
import sys
import threading
import time
from pathlib import Path

import pytest

import bambu_runner
from bambu_runner import ProfileNotFound, health, resolve_profiles, run_bambu_slice

NOZZLES = (0.2, 0.4, 0.6, 0.8)
PRESETS = ("detail", "standar", "cepat", "kuat")
MATERIALS = ("PLA", "PETG", "ABS", "ASA", "TPU")
LAYER_RATIO = {"detail": 0.3, "standar": 0.5, "cepat": 0.6, "kuat": 0.5}


@pytest.mark.parametrize("nozzle", NOZZLES)
@pytest.mark.parametrize("preset", PRESETS)
def test_resolves_p1s_profiles_for_every_nozzle_and_preset(nozzle: float, preset: str) -> None:
    for material in MATERIALS:
        try:
            profiles = resolve_profiles(nozzle, material, preset)
        except ProfileNotFound:
            # Only exotic combinations may be missing; the default 0.4 nozzle must cover everything.
            assert nozzle != 0.4, f"{material} {preset} must resolve on the 0.4 nozzle"
            continue
        machine_name = f"Bambu Lab P1S {nozzle:.1f} nozzle"
        assert profiles.machine["name"] == machine_name
        assert machine_name in profiles.process["compatible_printers"]
        assert abs(float(profiles.process["layer_height"]) - LAYER_RATIO[preset] * nozzle) <= 0.041
        assert machine_name in profiles.filament["compatible_printers"]
        assert profiles.filament["filament_type"][0] == material


def test_standar_on_04_is_the_020_standard_profile() -> None:
    profiles = resolve_profiles(0.4, "PLA", "standar")
    assert profiles.process["name"] == "0.20mm Standard @BBL X1C"
    assert profiles.filament["name"].startswith("Bambu PLA Basic")


def test_filament_choice_prefers_material_line_then_p1s_named_profiles() -> None:
    # The Basic line beats a profile whose name matches the nozzle (Bambu ships one PETG Basic for 0.6 and 0.8).
    assert resolve_profiles(0.6, "PETG", "standar").filament["name"].startswith("Bambu PETG Basic")
    # Among compatible PLA Basic profiles, the one written for the P1S and this nozzle wins.
    assert resolve_profiles(0.4, "PLA", "standar").filament["name"] == "Bambu PLA Basic @BBL P1S 0.4 nozzle"
    assert resolve_profiles(0.6, "PLA", "standar").filament["name"] == "Bambu PLA Basic @BBL P1S 0.6 nozzle"


def test_slices_20mm_cube_pla_standar(cube_stl: Path) -> None:
    res = run_bambu_slice(cube_stl, cube_stl.parent / "out", nozzle_mm=0.4, material="PLA", preset="standar")
    assert res["status"] == "PASS", res
    assert 1 <= res["weight_grams"] <= 10
    assert res["print_time_seconds"] > 0
    assert res["layer_count"] > 0
    assert Path(res["output_3mf_path"]).is_file()
    assert res["profile_version"] == health()["profile_version"]


def test_kuat_uses_more_filament_than_standar(cube_stl: Path) -> None:
    out = cube_stl.parent
    standar = run_bambu_slice(cube_stl, out / "s", nozzle_mm=0.4, material="PLA", preset="standar")
    kuat = run_bambu_slice(cube_stl, out / "k", nozzle_mm=0.4, material="PLA", preset="kuat")
    assert kuat["weight_grams"] > standar["weight_grams"] * 1.1


def test_health_reports_profile_version_that_changes_with_profiles(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    profiles = tmp_path / "profiles"
    (profiles / "process").mkdir(parents=True)
    monkeypatch.setenv("SLICER_PROFILES_DIR", str(profiles))
    empty = health()
    assert empty["ok"] is True
    assert empty["bambu_version"] == os.environ["BAMBU_STUDIO_VERSION"]
    assert empty["profile_version"] == f"{empty['bambu_version']}+stock"
    (profiles / "process" / "mine.json").write_text('{"name": "mine"}')
    first = health()["profile_version"]
    assert first != empty["profile_version"]
    (profiles / "process" / "mine.json").write_text('{"name": "mine", "wall_loops": "3"}')
    assert health()["profile_version"] != first


def test_timeout_returns_manual_review(heavy_stl: Path) -> None:
    res = run_bambu_slice(
        heavy_stl, heavy_stl.parent / "out", nozzle_mm=0.4, material="PLA", preset="detail", timeout_seconds=1
    )
    assert res["status"] == "MANUAL_REVIEW"
    assert "batas waktu" in res["error"]


def test_runs_without_display(cube_stl: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("DISPLAY", raising=False)
    assert not any(Path(p, "Xvfb").exists() for p in os.environ["PATH"].split(":"))
    res = run_bambu_slice(cube_stl, cube_stl.parent / "nodisplay", nozzle_mm=0.4, material="PLA", preset="standar")
    assert res["status"] == "PASS", res


def _stdin(request: dict) -> dict:
    proc = subprocess.run(
        [sys.executable, str(Path(bambu_runner.__file__).with_name("runner.py")), "--stdin"],
        input=json.dumps(request) + "\n",
        capture_output=True,
        text=True,
        timeout=120,
        env=os.environ.copy(),
    )
    assert proc.returncode == 0, proc.stderr
    return json.loads(proc.stdout)


def test_stdin_mode_slices_inside_jobs_dir(cube_stl: Path) -> None:
    res = _stdin(
        {
            "action": "slice",
            "input_path": str(cube_stl),
            "output_dir": str(cube_stl.parent / "stdin"),
            "nozzle_mm": 0.4,
            "material": "PLA",
            "preset": "standar",
            "timeout_seconds": 120,
        }
    )
    assert res["ok"] is True and res["slice"]["status"] == "PASS"


def test_stdin_mode_rejects_paths_outside_jobs_dir(jobs_dir: Path) -> None:
    res = _stdin({"action": "slice", "input_path": "/etc/passwd", "output_dir": str(jobs_dir / "x")})
    assert res["ok"] is False and "di luar" in res["error"]
    assert _stdin({"action": "nope"}) == {"ok": False, "error": "Unknown action: nope"}


def test_socket_mode_answers_health(tmp_path: Path) -> None:
    sock_path = tmp_path / "slicer.sock"
    env = {**os.environ, "SLICER_IPC_SOCKET": str(sock_path)}
    runner = Path(bambu_runner.__file__).with_name("runner.py")
    server = subprocess.Popen([sys.executable, str(runner), "--serve"], env=env)
    try:
        for _ in range(50):
            if sock_path.exists():
                break
            time.sleep(0.1)
        with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as client:
            client.connect(str(sock_path))
            client.sendall(b'{"action":"health"}\n')
            reply = client.makefile("r").readline()
        assert json.loads(reply)["ok"] is True
    finally:
        server.terminate()
        server.wait(timeout=10)


def test_socket_server_survives_a_bad_request(tmp_path: Path) -> None:
    sock_path = tmp_path / "s.sock"
    env = {**os.environ, "SLICER_IPC_SOCKET": str(sock_path)}
    server = subprocess.Popen(
        [sys.executable, str(Path(bambu_runner.__file__).with_name("runner.py")), "--serve"], env=env
    )
    try:
        for _ in range(50):
            if sock_path.exists():
                break
            time.sleep(0.1)
        replies = []
        for payload in (b"not json\n", b'{"action":"health"}\n'):
            with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as client:
                client.connect(str(sock_path))
                client.sendall(payload)
                replies.append(json.loads(client.makefile("r").readline()))
        assert replies[0]["ok"] is False
        assert replies[1]["ok"] is True
    finally:
        server.terminate()
        server.wait(timeout=10)


def test_concurrent_socket_requests_are_all_answered(tmp_path: Path) -> None:
    sock_path = tmp_path / "c.sock"
    env = {**os.environ, "SLICER_IPC_SOCKET": str(sock_path)}
    server = subprocess.Popen(
        [sys.executable, str(Path(bambu_runner.__file__).with_name("runner.py")), "--serve"], env=env
    )
    results: list[bool] = []

    def ask() -> None:
        with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as client:
            client.connect(str(sock_path))
            client.sendall(b'{"action":"health"}\n')
            results.append(json.loads(client.makefile("r").readline())["ok"])

    try:
        for _ in range(50):
            if sock_path.exists():
                break
            time.sleep(0.1)
        threads = [threading.Thread(target=ask) for _ in range(5)]
        for t in threads:
            t.start()
        for t in threads:
            t.join(timeout=30)
        assert results == [True] * 5
    finally:
        server.terminate()
        server.wait(timeout=10)


def test_usable_volumes_are_both_rectangles_around_the_exclusion_corner() -> None:
    from bambu_runner import usable_volumes

    p1s = {
        "printable_area": ["0x0", "256x0", "256x256", "0x256"],
        "bed_exclude_area": ["0x0", "18x0", "18x28", "0x28"],
        "printable_height": "250",
    }
    # Beside the corner 238 x 256, above it 256 x 228; minus a 5 mm brim per side. Largest first.
    assert usable_volumes(p1s, brim_mm=5) == [[228.0, 246.0, 250.0], [246.0, 218.0, 250.0]]
    tall = {**p1s, "bed_exclude_area": ["0x0", "40x0", "40x10", "0x10"]}
    assert usable_volumes(tall, brim_mm=0) == [[256.0, 246.0, 250.0], [216.0, 256.0, 250.0]]
    assert usable_volumes({**p1s, "bed_exclude_area": []}, brim_mm=5) == [[246.0, 246.0, 250.0]]
    # A strip the other one contains adds nothing.
    middle = {**p1s, "bed_exclude_area": ["0x0", "256x0", "256x28", "0x28"]}
    assert usable_volumes(middle, brim_mm=0) == [[256.0, 228.0, 250.0]]


def test_p1s_usable_volumes_come_from_the_machine_profile() -> None:
    from bambu_runner import printer_usable_volumes

    assert printer_usable_volumes(0.4) == [[228.0, 246.0, 250.0], [246.0, 218.0, 250.0]]
