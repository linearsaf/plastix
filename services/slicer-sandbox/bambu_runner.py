"""Headless Bambu Studio CLI wrapper for the Bambu Lab P1S, plus .gcode.3mf metadata parsing."""

from __future__ import annotations

import hashlib
import json
import os
import re
import signal
import subprocess
import tempfile
import time
import xml.etree.ElementTree as ET
import zipfile
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any

BAMBU_ROOT = Path("/opt/bambu-studio")
STOCK_DIR = BAMBU_ROOT / "resources" / "profiles" / "BBL"
DEFAULT_TIMEOUT_SECONDS = 300
PRINTER_MODEL = "Bambu Lab P1S"
# Stock P1S process profiles print a 5 mm brim on every side (ADR 0006).
BRIM_MM = 5.0

# Layer height as a fraction of the nozzle: on 0.4 mm this is 0.12 / 0.20 / 0.24 / 0.20 (PRD presets).
LAYER_RATIO = {"detail": 0.3, "standar": 0.5, "cepat": 0.6, "kuat": 0.5}
# Tie-break between profiles of the same layer height.
PRESET_KEYWORDS = {
    "detail": ("High Quality", "Fine"),
    "standar": ("Standard",),
    "cepat": ("Standard", "Draft"),
    "kuat": ("Standard",),
}
KUAT_OVERRIDES = {"sparse_infill_density": "35%", "wall_loops": "4", "top_shell_layers": "5", "bottom_shell_layers": "4"}
FILAMENT_PREFERENCE = {
    "PLA": ("Bambu PLA Basic", "Generic PLA"),
    "PETG": ("Bambu PETG Basic", "Bambu PETG HF", "Generic PETG"),
    "ABS": ("Bambu ABS", "Generic ABS"),
    "ASA": ("Bambu ASA", "Generic ASA"),
    "TPU": ("Bambu TPU 95A", "Generic TPU"),
}


class ProfileNotFound(LookupError):
    pass


@dataclass(frozen=True)
class Profiles:
    machine: dict[str, Any]
    process: dict[str, Any]
    filament: dict[str, Any]


def profiles_dir() -> Path:
    return Path(os.environ.get("SLICER_PROFILES_DIR", "/profiles"))


def bambu_version() -> str:
    return os.environ.get("BAMBU_STUDIO_VERSION", "unknown")


def profile_version() -> str:
    """`<bambu>+<12 hex>` over every custom profile file, or `<bambu>+stock` when there are none."""
    files = sorted(p for p in profiles_dir().rglob("*.json") if p.is_file())
    if not files:
        return f"{bambu_version()}+stock"
    digest = hashlib.sha256()
    for path in files:
        digest.update(str(path.relative_to(profiles_dir())).encode())
        digest.update(b"\0")
        digest.update(path.read_bytes())
    return f"{bambu_version()}+{digest.hexdigest()[:12]}"


def health() -> dict[str, Any]:
    return {"ok": True, "bambu_version": bambu_version(), "profile_version": profile_version()}


@lru_cache(maxsize=None)
def _stock_index(kind: str) -> dict[str, Path]:
    return {json.loads(p.read_text(encoding="utf-8")).get("name", p.stem): p for p in (STOCK_DIR / kind).glob("*.json")}


def _flatten(kind: str, path: Path) -> dict[str, Any]:
    """Merge a profile with its `inherits` chain (child wins), as the CLI needs it offline."""
    chain: list[dict[str, Any]] = []
    seen: set[str] = set()
    current: Path | None = path
    while current is not None:
        data = json.loads(current.read_text(encoding="utf-8"))
        chain.append(data)
        parent = data.get("inherits")
        if not parent or parent in seen:
            break
        seen.add(parent)
        custom = profiles_dir() / kind / f"{parent}.json"
        current = custom if custom.exists() else _stock_index(kind).get(parent)
    merged: dict[str, Any] = {}
    for layer in reversed(chain):
        merged.update(layer)
    merged.pop("inherits", None)
    return merged


def _candidates(kind: str, machine_name: str) -> list[dict[str, Any]]:
    """Instantiable profiles for this machine, custom ones (Saf's exports) first."""
    found: list[dict[str, Any]] = []
    custom_dir = profiles_dir() / kind
    paths = sorted(custom_dir.glob("*.json")) if custom_dir.exists() else []
    paths += sorted(_stock_index(kind).values())
    for path in paths:
        raw = json.loads(path.read_text(encoding="utf-8"))
        if raw.get("instantiation") == "false" or machine_name not in raw.get("compatible_printers", []):
            continue
        flat = _flatten(kind, path)
        flat["_custom"] = path.is_relative_to(custom_dir)
        found.append(flat)
    return found


def _first_value(value: Any) -> str:
    return str(value[0] if isinstance(value, list) else value)


def _machine_name(nozzle_mm: float) -> str:
    return f"{PRINTER_MODEL} {nozzle_mm:.1f} nozzle"


def machine_profile(nozzle_mm: float) -> dict[str, Any]:
    machine_name = _machine_name(nozzle_mm)
    machine_path = profiles_dir() / "machine" / f"{machine_name}.json"
    if not machine_path.exists():
        machine_path = _stock_index("machine").get(machine_name)  # type: ignore[assignment]
    if machine_path is None:
        raise ProfileNotFound(f"Profil mesin tidak ada: {machine_name}")
    return _flatten("machine", machine_path)


def _points(value: Any) -> list[tuple[float, float]]:
    items = value.split(",") if isinstance(value, str) else list(value or [])
    points = []
    for item in items:
        x, _, y = str(item).strip().partition("x")
        points.append((float(x), float(y)))
    return points


def usable_volumes(machine: dict[str, Any], brim_mm: float = BRIM_MM) -> list[list[float]]:
    """[x, y, z] mm per maximal axis-aligned rectangle of `printable_area` that avoids `bed_exclude_area`
    (the P1S corner leaves an L: one strip beside it, one above it), shrunk by the brim on every side,
    by `printable_height`. Largest footprint first."""
    bed = _points(machine["printable_area"])
    x0, x1 = min(p[0] for p in bed), max(p[0] for p in bed)
    y0, y1 = min(p[1] for p in bed), max(p[1] for p in bed)
    rects = [(x1 - x0, y1 - y0)]
    excluded = _points(machine.get("bed_exclude_area"))
    if excluded:
        ex0, ex1 = max(x0, min(p[0] for p in excluded)), min(x1, max(p[0] for p in excluded))
        ey0, ey1 = max(y0, min(p[1] for p in excluded)), min(y1, max(p[1] for p in excluded))
        if ex0 < ex1 and ey0 < ey1:
            width, depth = x1 - x0, y1 - y0
            strips = [(ex0 - x0, depth), (x1 - ex1, depth), (width, ey0 - y0), (width, y1 - ey1)]
            rects = [r for r in strips if r[0] > 0 and r[1] > 0]
    # Drop duplicates and strips another strip contains.
    rects = [r for i, r in enumerate(rects)
             if not any(o[0] >= r[0] and o[1] >= r[1] and (o != r or j < i) for j, o in enumerate(rects) if j != i)]  # fmt: skip
    rects.sort(key=lambda r: r[0] * r[1], reverse=True)
    height = float(_first_value(machine["printable_height"]))
    return [[max(w - 2 * brim_mm, 0.0), max(d - 2 * brim_mm, 0.0), height] for w, d in rects]


def printer_usable_volumes(nozzle_mm: float) -> list[list[float]]:
    return usable_volumes(machine_profile(nozzle_mm))


def resolve_profiles(nozzle_mm: float, material: str, preset: str) -> Profiles:
    machine_name = _machine_name(nozzle_mm)
    machine = machine_profile(nozzle_mm)

    if preset not in LAYER_RATIO:
        raise ProfileNotFound(f"Preset tidak dikenal: {preset}")
    target = LAYER_RATIO[preset] * nozzle_mm
    keywords = PRESET_KEYWORDS[preset]
    processes = _candidates("process", machine_name)
    if not processes:
        raise ProfileNotFound(f"Tidak ada profil proses untuk {machine_name}")

    def process_rank(p: dict[str, Any]) -> tuple[float, int, int]:
        keyword_rank = next((i for i, k in enumerate(keywords) if k in p["name"]), len(keywords))
        return (round(abs(float(_first_value(p["layer_height"])) - target), 3), 0 if p["_custom"] else 1, keyword_rank)

    process = min(processes, key=process_rank)

    prefixes = FILAMENT_PREFERENCE.get(material.upper())
    if prefixes is None:
        raise ProfileNotFound(f"Material tidak dikenal: {material}")
    filaments = [
        f for f in _candidates("filament", machine_name) if _first_value(f.get("filament_type", "")) == material.upper()
    ]

    def filament_rank(f: dict[str, Any]) -> tuple[int, int, int, int]:
        name = f["name"]
        prefix_rank = next((i for i, p in enumerate(prefixes) if name.startswith(p + " ")), len(prefixes))
        named_nozzle = re.search(r"(\d\.\d) nozzle", name)
        other_nozzle = 1 if named_nozzle and float(named_nozzle.group(1)) != nozzle_mm else 0
        return (0 if f["_custom"] else 1, prefix_rank, other_nozzle, 0 if "P1S" in name else 1)

    filaments = [f for f in filaments if f["_custom"] or filament_rank(f)[1] < len(prefixes)]
    if not filaments:
        raise ProfileNotFound(f"Tidak ada profil filamen {material} untuk {machine_name}")
    filament = min(filaments, key=filament_rank)
    return Profiles(machine=machine, process=process, filament=filament)


def _parse_duration(text: str) -> int:
    text = text.strip()
    if text.isdigit():
        return int(text)
    units = {"d": 86400, "h": 3600, "m": 60, "s": 1}
    return sum(int(n) * units[u] for n, u in re.findall(r"(\d+)\s*([dhms])", text.lower()))


DEFAULT_SLOT_COLORS = ("#FFFFFF", "#000000", "#0055BF", "#D9232E")


def parse_gcode_3mf_metadata(path: Path, *, slot_count: int = 1) -> dict[str, Any]:
    """Filament weight (g), per-slot weights, print time (s), metres and layer count from a .gcode.3mf."""
    slots = max(1, int(slot_count))
    slot_weights = [0.0] * slots
    weight = 0.0
    seconds = 0
    meters = 0.0
    layers = 0
    warnings: list[str] = []
    with zipfile.ZipFile(path) as zf:
        names = set(zf.namelist())
        if "Metadata/slice_info.config" in names:
            root = ET.fromstring(zf.read("Metadata/slice_info.config"))
            for plate in root.findall(".//plate"):
                for meta in plate.findall("metadata"):
                    key, value = meta.attrib.get("key", ""), meta.attrib.get("value", "")
                    if key == "prediction" and value:
                        seconds += _parse_duration(value)
                    elif key == "weight" and value:
                        weight += float(value)
                for fil in plate.findall("filament"):
                    meters += float(fil.attrib.get("used_m", 0) or 0)
                    used_g = float(fil.attrib.get("used_g", 0) or 0)
                    if weight == 0.0:
                        weight += used_g
                    if slots > 1:
                        try:
                            fid = int(fil.attrib.get("id", "0"))
                        except ValueError:
                            fid = 0
                        if 1 <= fid <= slots:
                            slot_weights[fid - 1] = round(slot_weights[fid - 1] + used_g, 2)
                warnings += [w.attrib["msg"] for w in plate.findall("warning") if w.attrib.get("msg")]
        for name in sorted(n for n in names if n.startswith("Metadata/") and n.endswith(".gcode")):
            with zf.open(name) as gcode:
                for _ in range(400):
                    line = gcode.readline().decode("utf-8", errors="ignore").strip()
                    if not line:
                        break
                    if layers == 0 and "total layer number" in line.lower():
                        match = re.search(r"(\d+)", line)
                        layers = int(match.group(1)) if match else 0
    if weight == 0.0 and slots > 1:
        weight = sum(slot_weights)
    if slots == 1:
        slot_weights = [round(weight, 2)]
    return {
        "weight_grams": round(weight, 2),
        "slot_count": slots,
        "slot_weights_grams": slot_weights,
        "print_time_seconds": int(seconds),
        "filament_meters": round(meters, 3),
        "layer_count": layers,
        "slicer_warnings": warnings,
    }


def _write_profile(profile: dict[str, Any], path: Path, overrides: dict[str, Any] | None = None) -> Path:
    data = {k: v for k, v in profile.items() if not k.startswith("_")}
    data.update(overrides or {})
    path.write_text(json.dumps(data), encoding="utf-8")
    return path


def run_bambu_slice(
    input_mesh_path: str | Path,
    output_dir: str | Path,
    *,
    nozzle_mm: float = 0.4,
    material: str = "PLA",
    preset: str = "standar",
    slot_count: int = 1,
    timeout_seconds: int = DEFAULT_TIMEOUT_SECONDS,
) -> dict[str, Any]:
    """Slice one mesh as-is (orientation and scale are applied by the caller) and parse the result."""
    slots = max(1, int(slot_count))
    src = Path(input_mesh_path)
    out_dir = Path(output_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    output_3mf = out_dir / f"{src.stem}.gcode.3mf"
    version = profile_version()
    try:
        profiles = resolve_profiles(nozzle_mm, material, preset)
    except ProfileNotFound as exc:
        return {"status": "MANUAL_REVIEW", "error": str(exc), "profile_version": version}

    with tempfile.TemporaryDirectory(prefix="bambu_job_") as tmp:
        tmp_root = Path(tmp)
        process_overrides: dict[str, str] = {
            "curr_bed_type": profiles.process.get("curr_bed_type") or "Textured PEI Plate"
        }
        if preset == "kuat":
            process_overrides.update(KUAT_OVERRIDES)
        if slots > 1:
            process_overrides["enable_prime_tower"] = "1"
        machine_json = _write_profile(profiles.machine, tmp_root / "machine.json")
        process_json = _write_profile(profiles.process, tmp_root / "process.json", process_overrides)
        if slots == 1:
            filaments_arg = str(_write_profile(profiles.filament, tmp_root / "filament.json"))
            extra_flags: list[str] = []
        else:
            filament_paths = [
                str(
                    _write_profile(
                        profiles.filament,
                        tmp_root / f"filament_{i + 1}.json",
                        {"filament_colour": [DEFAULT_SLOT_COLORS[i % len(DEFAULT_SLOT_COLORS)]]},
                    )
                )
                for i in range(slots)
            ]
            filaments_arg = ";".join(filament_paths)
            extra_flags = ["--allow-multicolor-oneplate"]
        cmd = [
            str(BAMBU_ROOT / "AppRun"),
            "--load-settings", f"{machine_json};{process_json}",
            "--load-filaments", filaments_arg,
            *extra_flags,
            "--orient", "0",
            "--arrange", "1",
            "--ensure-on-bed",
            "--slice", "0",
            "--outputdir", str(out_dir),
            "--export-3mf", output_3mf.name,
            str(src),
        ]  # fmt: skip
        env = {
            "PATH": os.environ.get("PATH", "/usr/bin:/bin"),
            "HOME": str(tmp_root / "home"),
            "XDG_CONFIG_HOME": str(tmp_root / "home" / ".config"),
            "XDG_CACHE_HOME": str(tmp_root / "cache"),
            "XDG_RUNTIME_DIR": str(tmp_root / "runtime"),
            "LD_LIBRARY_PATH": str(BAMBU_ROOT / "bin"),
            "LIBGL_ALWAYS_SOFTWARE": "1",
            "LC_ALL": "C",
        }
        for key in ("HOME", "XDG_CACHE_HOME", "XDG_RUNTIME_DIR"):
            Path(env[key]).mkdir(parents=True, exist_ok=True, mode=0o700)

        started = time.monotonic()
        proc = subprocess.Popen(
            cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, env=env, start_new_session=True
        )
        try:
            stdout, stderr = proc.communicate(timeout=timeout_seconds)
        except subprocess.TimeoutExpired:
            os.killpg(proc.pid, signal.SIGKILL)
            proc.communicate()
            return {
                "status": "MANUAL_REVIEW",
                "error": f"Slicing melebihi batas waktu {timeout_seconds} detik.",
                "profile_version": version,
                "elapsed_ms": int((time.monotonic() - started) * 1000),
            }
        elapsed_ms = int((time.monotonic() - started) * 1000)

    if proc.returncode != 0 or not output_3mf.exists():
        log = f"{stdout}\n{stderr}"
        error = (
            "Model tidak muat di area cetak nyata printer (zona larangan atau brim); perlu ditinjau."
            if "print volume" in log
            else f"Bambu Studio CLI gagal (exit code {proc.returncode})."
        )
        return {
            "status": "MANUAL_REVIEW",
            "error": error,
            "diagnostic": (stderr or stdout or "")[-1200:],
            "profile_version": version,
            "elapsed_ms": elapsed_ms,
        }
    meta = parse_gcode_3mf_metadata(output_3mf, slot_count=slots)
    status = "PASS" if meta["weight_grams"] > 0 and meta["print_time_seconds"] > 0 else "MANUAL_REVIEW"
    result: dict[str, Any] = {
        "status": status,
        "output_3mf_path": str(output_3mf),
        "profile_version": version,
        "profiles_used": {k: getattr(profiles, k)["name"] for k in ("machine", "process", "filament")},
        "elapsed_ms": elapsed_ms,
        **meta,
    }
    if status != "PASS":
        result["error"] = "Output .gcode.3mf tidak memuat berat atau waktu cetak yang valid."
    return result
