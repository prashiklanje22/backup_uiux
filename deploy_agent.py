#!/usr/bin/env python3
"""
GFP Deploy Agent — runs on the HOST machine (not inside Docker).
Listens on localhost:9998, executes deploy commands, streams logs.

Usage:
    python3 deploy_agent.py
    python3 deploy_agent.py --port 9998 --root /path/to/gfp

Setup as systemd service: see deploy/deploy-agent.service
"""
import argparse
import json
import os
import subprocess
import sys
import threading
import uuid
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

# ── config ────────────────────────────────────────────────────────────────────

DEFAULT_PORT  = 9998
PROJECT_ROOT  = Path(__file__).resolve().parent          # directory of this file
DEPLOY_SCRIPT = PROJECT_ROOT / "deploy.sh"
TOKEN         = os.environ.get("DEPLOY_TOKEN", "gfp-deploy-2024")

# ── action definitions ────────────────────────────────────────────────────────

ACTION_CMDS = {
    # Fast restart — no image rebuild (picks up bind-mounted generated files on backend)
    "docker_restart":     [["docker", "compose", "restart"]],
    # Rebuild frontend only — picks up newly generated routes.jsx (faster than full rebuild)
    "rebuild_frontend":   [["docker", "compose", "up", "-d", "--build", "--no-deps", "frontend"]],
    # Rebuild backend only — picks up new Python deps / code changes
    "rebuild_backend":    [["docker", "compose", "up", "-d", "--build", "--no-deps", "backend"]],
    # Full rebuild — rebuilds all Docker images (needed for pip/npm package changes)
    "docker_rebuild":     [["docker", "compose", "up", "-d", "--build"]],
    # Git only
    "git_pull":           [["git", "pull"]],
    # Pull + full rebuild
    "pull_and_rebuild":   [["git", "pull"], ["docker", "compose", "up", "-d", "--build"]],
    # Legacy: runs deploy.sh (git pull + rebuild combined)
    "deploy":             None,
}

# ── job store ─────────────────────────────────────────────────────────────────

_jobs: dict[str, dict] = {}
_lock = threading.Lock()


def _run_script(job_id: str, root: Path, script: Path) -> None:
    """Legacy runner — executes deploy.sh."""
    try:
        proc = subprocess.Popen(
            ["/bin/bash", str(script)],
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            cwd=str(root),
        )
        assert proc.stdout
        for raw in proc.stdout:
            line = raw.decode(errors="replace")
            with _lock:
                _jobs[job_id]["logs"].append(line)
        proc.wait()
        with _lock:
            rc = proc.returncode
            _jobs[job_id]["returncode"] = rc
            _jobs[job_id]["status"] = "done" if rc == 0 else "error"
            _jobs[job_id]["logs"].append(
                "\n[COMPLETED SUCCESSFULLY]\n" if rc == 0
                else f"\n[FAILED] exit code {rc}\n"
            )
    except Exception as exc:
        with _lock:
            _jobs[job_id]["logs"].append(f"[ERROR] {exc}\n")
            _jobs[job_id]["status"] = "error"


def _run_commands(job_id: str, root: Path, cmds: list) -> None:
    """Run a list of commands sequentially, streaming output."""
    try:
        for cmd in cmds:
            with _lock:
                _jobs[job_id]["logs"].append(f"$ {' '.join(cmd)}\n")
            proc = subprocess.Popen(
                cmd,
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                cwd=str(root),
            )
            assert proc.stdout
            for raw in proc.stdout:
                line = raw.decode(errors="replace")
                with _lock:
                    _jobs[job_id]["logs"].append(line)
            proc.wait()
            with _lock:
                rc = proc.returncode
                _jobs[job_id]["returncode"] = rc
                if rc != 0:
                    _jobs[job_id]["status"] = "error"
                    _jobs[job_id]["logs"].append(f"\n[FAILED] exit code {rc}\n")
                    return
        with _lock:
            _jobs[job_id]["status"] = "done"
            _jobs[job_id]["logs"].append("\n[COMPLETED SUCCESSFULLY]\n")
    except Exception as exc:
        with _lock:
            _jobs[job_id]["logs"].append(f"[ERROR] {exc}\n")
            _jobs[job_id]["status"] = "error"


# ── HTTP handler ──────────────────────────────────────────────────────────────

class Handler(BaseHTTPRequestHandler):

    def _auth(self) -> bool:
        return self.headers.get("X-Deploy-Token", "") == TOKEN

    def _json(self, code: int, data: dict) -> None:
        body = json.dumps(data).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _read_body(self) -> dict:
        length = int(self.headers.get("Content-Length", 0))
        if not length:
            return {}
        try:
            return json.loads(self.rfile.read(length))
        except Exception:
            return {}

    def do_GET(self):
        parsed = urlparse(self.path)

        # Health check — no auth needed
        if parsed.path == "/health":
            self._json(200, {"status": "ok", "agent": "gfp-deploy"})
            return

        if not self._auth():
            self._json(403, {"error": "forbidden"}); return

        # GET /job/<id>?cursor=N
        if parsed.path.startswith("/job/"):
            job_id = parsed.path.split("/")[2]
            qs     = parse_qs(parsed.query)
            cursor = int(qs.get("cursor", ["0"])[0])

            with _lock:
                job = _jobs.get(job_id)
            if not job:
                self._json(404, {"error": "not found"}); return

            with _lock:
                logs      = job["logs"]
                new_lines = logs[cursor:]
                status    = job["status"]
                rc        = job["returncode"]

            self._json(200, {
                "status":     status,
                "returncode": rc,
                "new_lines":  new_lines,
                "cursor":     cursor + len(new_lines),
            })
            return

        self._json(404, {"error": "not found"})

    def do_POST(self):
        if not self._auth():
            self._json(403, {"error": "forbidden"}); return

        # POST /start  —  body: {"action": "docker_restart"}
        if self.path == "/start":
            body   = self._read_body()
            action = body.get("action", "deploy")

            if action not in ACTION_CMDS:
                self._json(400, {"error": f"Unknown action: {action}"}); return

            job_id = str(uuid.uuid4())[:8]
            with _lock:
                _jobs[job_id] = {"status": "running", "logs": [], "returncode": None}

            cmds = ACTION_CMDS[action]
            if cmds is None:
                # legacy path: run deploy.sh
                t = threading.Thread(
                    target=_run_script,
                    args=(job_id, PROJECT_ROOT, DEPLOY_SCRIPT),
                    daemon=True,
                )
            else:
                t = threading.Thread(
                    target=_run_commands,
                    args=(job_id, PROJECT_ROOT, cmds),
                    daemon=True,
                )
            t.start()
            self._json(200, {"job_id": job_id})
            return

        self._json(404, {"error": "not found"})

    def log_message(self, fmt, *args):  # silence default access log
        pass


# ── main ──────────────────────────────────────────────────────────────────────

def main():
    parser = argparse.ArgumentParser(description="GFP Deploy Agent")
    parser.add_argument("--port", type=int, default=DEFAULT_PORT)
    parser.add_argument("--root", type=str, default=str(PROJECT_ROOT))
    args = parser.parse_args()

    global PROJECT_ROOT, DEPLOY_SCRIPT
    PROJECT_ROOT  = Path(args.root).resolve()
    DEPLOY_SCRIPT = PROJECT_ROOT / "deploy.sh"

    if not DEPLOY_SCRIPT.exists():
        print(f"[WARN] deploy.sh not found at {DEPLOY_SCRIPT} (legacy deploy action unavailable)",
              file=sys.stderr)

    if DEPLOY_SCRIPT.exists():
        os.chmod(DEPLOY_SCRIPT, 0o755)

    print(f"GFP Deploy Agent")
    print(f"  listening : localhost:{args.port}")
    print(f"  project   : {PROJECT_ROOT}")
    print(f"  actions   : {', '.join(ACTION_CMDS.keys())}")
    print(f"  token env : DEPLOY_TOKEN (current: {'set' if os.environ.get('DEPLOY_TOKEN') else 'default'})")
    print()

    server = HTTPServer(("127.0.0.1", args.port), Handler)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")


if __name__ == "__main__":
    main()
