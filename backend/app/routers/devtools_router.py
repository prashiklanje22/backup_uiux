"""
Dev-tools / server-control endpoints.
Registered at /api/admin/* (no /seed sub-prefix).
"""
from __future__ import annotations

import os
import socket
import subprocess
import sys
import time
from pathlib import Path

from fastapi import APIRouter, BackgroundTasks

router = APIRouter(prefix="/admin", tags=["Dev Tools"])

# ─── Helpers ──────────────────────────────────────────────────────────────────

def _frontend_dir() -> Path:
    """Resolve the frontend directory relative to this file's location."""
    # this file → app/routers/ → app/ → backend/ → gfp/ → frontend/
    return Path(__file__).resolve().parent.parent.parent.parent / "frontend"


def _is_port_open(port: int, host: str = "127.0.0.1", timeout: float = 1.0) -> bool:
    try:
        with socket.create_connection((host, port), timeout=timeout):
            return True
    except OSError:
        return False


# ─── Backend restart ──────────────────────────────────────────────────────────

def _do_restart_backend() -> None:
    time.sleep(0.8)                          # let the HTTP response flush first
    os.execv(sys.executable, [sys.executable] + sys.argv)


@router.post("/restart")
async def restart_backend(background_tasks: BackgroundTasks):
    """
    In-place backend restart via os.execv.
    Preserves the same port, args, and environment.
    Poll GET /api/health to detect when the server is back.
    """
    background_tasks.add_task(_do_restart_backend)
    return {"ok": True, "message": "Backend restarting. Poll /api/health until it responds."}


# ─── Frontend (Vite) restart ──────────────────────────────────────────────────

def _do_restart_frontend(port: int = 5174) -> None:
    time.sleep(0.5)

    # Kill whatever process is on the Vite port (Windows PowerShell)
    try:
        subprocess.run(
            [
                "powershell", "-Command",
                f"(Get-NetTCPConnection -LocalPort {port} -ErrorAction SilentlyContinue)"
                f".OwningProcess | Sort-Object -Unique"
                f" | ForEach-Object {{ Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue }}",
            ],
            capture_output=True,
            timeout=10,
        )
    except Exception:
        pass

    # Give the OS a moment to release the port
    time.sleep(1.5)

    # Start a fresh Vite process (hidden console window on Windows)
    kwargs: dict = {
        "cwd":    str(_frontend_dir()),
        "shell":  True,
        "stdout": subprocess.DEVNULL,
        "stderr": subprocess.DEVNULL,
    }
    if os.name == "nt":
        kwargs["creationflags"] = subprocess.CREATE_NO_WINDOW

    subprocess.Popen("npm run dev", **kwargs)


@router.post("/restart/frontend")
async def restart_frontend(background_tasks: BackgroundTasks):
    """
    Kill the Vite dev server (port 5174) and restart `npm run dev`.
    Poll GET /api/admin/frontend-status until {"up": true}.
    """
    background_tasks.add_task(_do_restart_frontend)
    return {"ok": True, "message": "Frontend restarting. Poll /api/admin/frontend-status."}


@router.get("/frontend-status")
async def frontend_status():
    """Return whether something is listening on the Vite port (5174)."""
    return {"up": _is_port_open(5174)}
