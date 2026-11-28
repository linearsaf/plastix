"""Sandbox entrypoint: one JSON request in, one JSON response out.

  --serve   Unix socket server (prod, Linux, CI), one request per connection.
  --stdin   Read one request from stdin, write the response to stdout (`docker exec -i`, dev Windows).
  --health  Exit 0 when the runtime is usable (compose healthcheck).
"""

from __future__ import annotations

import json
import os
import socket
import sys
import threading
from pathlib import Path
from typing import Any

from bambu_runner import BAMBU_ROOT, health, run_bambu_slice

MAX_REQUEST_BYTES = 1 << 20


def jobs_root() -> Path:
    return Path(os.environ.get("SLICER_JOBS_DIR", "/var/slicer-jobs")).resolve()


def inside_jobs(path_str: str) -> Path:
    root = jobs_root()
    resolved = Path(path_str).resolve()
    if root not in resolved.parents:
        raise ValueError(f"Path di luar direktori job: {path_str}")
    return resolved


def handle(req: dict[str, Any]) -> dict[str, Any]:
    action = req.get("action")
    if action == "health":
        return health()
    if action == "slice":
        return {
            "ok": True,
            "slice": run_bambu_slice(
                inside_jobs(req["input_path"]),
                inside_jobs(req["output_dir"]),
                nozzle_mm=float(req.get("nozzle_mm", 0.4)),
                material=str(req.get("material", "PLA")),
                preset=str(req.get("preset", "standar")),
                timeout_seconds=int(req.get("timeout_seconds", 300)),
            ),
        }
    if action == "assess_and_slice":
        from assess import assess_and_slice

        return {"ok": True, **assess_and_slice(req, inside_jobs)}
    if action == "make_preview":
        from mesh_analyzer import export_preview_glb

        return {
            "ok": True,
            **export_preview_glb(
                inside_jobs(req["input_path"]),
                inside_jobs(req["output_path"]),
                max_faces=int(req.get("max_faces", 40_000)),
            ),
        }
    return {"ok": False, "error": f"Unknown action: {action}"}


def respond(raw: str) -> str:
    try:
        req = json.loads(raw)
        if not isinstance(req, dict):
            raise ValueError("Request harus objek JSON")
        res = handle(req)
    except Exception as exc:  # every failure becomes a protocol-level error, never a crash
        res = {"ok": False, "error": str(exc)}
    return json.dumps(res) + "\n"


def _serve_connection(conn: socket.socket) -> None:
    with conn:
        buf = b""
        while b"\n" not in buf and len(buf) <= MAX_REQUEST_BYTES:
            chunk = conn.recv(65536)
            if not chunk:
                break
            buf += chunk
        if len(buf) > MAX_REQUEST_BYTES:
            reply = json.dumps({"ok": False, "error": "Request terlalu besar"}) + "\n"
        else:
            reply = respond(buf.decode("utf-8", errors="replace").strip())
        conn.sendall(reply.encode("utf-8"))


def serve() -> None:
    path = Path(os.environ.get("SLICER_IPC_SOCKET", "/run/slicer-ipc/slicer.sock"))
    path.parent.mkdir(parents=True, exist_ok=True)
    path.unlink(missing_ok=True)
    server = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    server.bind(str(path))
    # 660 when the worker shares gid 10001 (prod); 666 when it runs as another host user (CI).
    os.chmod(path, int(os.environ.get("SLICER_IPC_SOCKET_MODE", "660"), 8))
    server.listen(16)
    print(f"[slicer-sandbox] listening on {path}", flush=True)
    while True:
        conn, _ = server.accept()
        threading.Thread(target=_serve_connection, args=(conn,), daemon=True).start()


def main(argv: list[str]) -> int:
    # Job outputs must stay writable for the worker, which cleans the job dir as another user.
    os.umask(0)
    if "--serve" in argv:
        serve()
        return 0
    if "--stdin" in argv:
        sys.stdout.write(respond(sys.stdin.read(MAX_REQUEST_BYTES)))
        return 0
    if "--health" in argv:
        return 0 if (BAMBU_ROOT / "AppRun").exists() and health()["ok"] else 1
    print(__doc__, file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
