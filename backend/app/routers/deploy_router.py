"""
Deploy control router.

In Docker (production): delegates to deploy_agent.py running on the host
  via http://host.docker.internal:9998

In dev (uvicorn on host): runs git/docker commands directly (no agent needed)

Agent detection: tries GET /health on the agent; if it responds, use it.
"""
from __future__ import annotations

import asyncio
import os
import uuid
from pathlib import Path

import httpx
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from pydantic import BaseModel

from app.core.dependencies import get_current_user

router = APIRouter(prefix="/admin/deploy", tags=["deploy"])

PROJECT_ROOT  = Path(__file__).resolve().parent.parent.parent.parent
AGENT_BASE    = os.environ.get("DEPLOY_AGENT_URL", "http://host.docker.internal:9998")
DEPLOY_TOKEN  = os.environ.get("DEPLOY_TOKEN", "gfp-deploy-2024")
_AGENT_HEADERS = {"X-Deploy-Token": DEPLOY_TOKEN}

# In-memory store for direct-mode jobs (dev only)
_jobs: dict[str, dict] = {}


# ─── agent availability ───────────────────────────────────────────────────────

async def _agent_available() -> bool:
    try:
        async with httpx.AsyncClient(timeout=2) as c:
            r = await c.get(f"{AGENT_BASE}/health")
            return r.status_code == 200
    except Exception:
        return False


# ─── direct-mode (dev) job runner ────────────────────────────────────────────

async def _run_direct(job_id: str, cmds: list[list[str]], cwd: Path) -> None:
    _jobs[job_id]["status"] = "running"
    for cmd in cmds:
        _jobs[job_id]["logs"].append(f"$ {' '.join(cmd)}\n")
        try:
            proc = await asyncio.create_subprocess_exec(
                *cmd,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.STDOUT,
                cwd=str(cwd),
            )
            assert proc.stdout
            async for raw in proc.stdout:
                _jobs[job_id]["logs"].append(raw.decode(errors="replace"))
            await proc.wait()
            _jobs[job_id]["returncode"] = proc.returncode
            if proc.returncode != 0:
                _jobs[job_id]["status"] = "error"
                _jobs[job_id]["logs"].append(f"\n[FAILED] exit code {proc.returncode}\n")
                return
        except Exception as exc:
            _jobs[job_id]["status"] = "error"
            _jobs[job_id]["logs"].append(f"[ERROR] {exc}\n")
            return
    _jobs[job_id]["status"] = "done"
    _jobs[job_id]["logs"].append("\n[COMPLETED SUCCESSFULLY]\n")


# ─── git info helper ──────────────────────────────────────────────────────────

def _run_sync(cmd: list[str], cwd: Path, timeout: int = 8) -> str:
    import subprocess
    try:
        return subprocess.check_output(
            cmd, cwd=str(cwd), text=True,
            stderr=subprocess.STDOUT, timeout=timeout,
        ).strip()
    except Exception:
        return ""


# ─── endpoints ────────────────────────────────────────────────────────────────

@router.get("/info")
async def get_info(user=Depends(get_current_user)):
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")

    branch      = _run_sync(["git", "rev-parse", "--abbrev-ref", "HEAD"], PROJECT_ROOT)
    last_commit = _run_sync(["git", "log", "--oneline", "-1"], PROJECT_ROOT)
    git_status  = _run_sync(["git", "status", "--short"], PROJECT_ROOT)
    remote_url  = _run_sync(["git", "remote", "get-url", "origin"], PROJECT_ROOT)

    ahead_behind = _run_sync(
        ["git", "rev-list", "--left-right", "--count", "HEAD...@{upstream}"],
        PROJECT_ROOT,
    )
    ahead, behind = 0, 0
    if "\t" in ahead_behind:
        a, b = ahead_behind.split("\t")
        ahead, behind = int(a or 0), int(b or 0)

    docker_raw = _run_sync(
        ["docker", "ps", "--format", "{{.Names}}\t{{.Status}}\t{{.Image}}"],
        PROJECT_ROOT, timeout=6,
    )
    containers = []
    for line in docker_raw.splitlines():
        parts = line.split("\t")
        if len(parts) >= 2:
            containers.append({
                "name":   parts[0],
                "status": parts[1],
                "image":  parts[2] if len(parts) > 2 else "",
            })

    agent_up = await _agent_available()

    return {
        "project_root":      str(PROJECT_ROOT),
        "git_branch":        branch or "unknown",
        "git_last_commit":   last_commit or "no commits",
        "git_status":        git_status,
        "remote_url":        remote_url,
        "commits_ahead":     ahead,
        "commits_behind":    behind,
        "docker_containers": containers,
        "agent_available":   agent_up,
        "mode":              "agent" if agent_up else "direct",
    }


class StartRequest(BaseModel):
    action: str  # git_pull | docker_restart | docker_rebuild | pull_and_rebuild


ALLOWED_ACTIONS = {"git_pull", "docker_restart", "docker_rebuild", "pull_and_rebuild"}


@router.post("/start")
async def start_job(
    req: StartRequest,
    bg: BackgroundTasks,
    user=Depends(get_current_user),
):
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")

    if req.action not in ALLOWED_ACTIONS:
        raise HTTPException(400, f"Unknown action: {req.action}")

    # ── agent mode (Docker / production) ─────────────────────────────────────
    if await _agent_available():
        try:
            async with httpx.AsyncClient(timeout=5) as c:
                r = await c.post(
                    f"{AGENT_BASE}/start",
                    headers=_AGENT_HEADERS,
                    json={"action": req.action},   # pass action so agent runs the right command
                )
            data = r.json()
            job_id = data["job_id"]
            # mirror job in local store so /job/{id} endpoint works uniformly
            _jobs[job_id] = {
                "status": "running", "action": req.action,
                "logs": [], "returncode": None,
                "_agent": True,  # flag: poll from agent
            }
            return {"job_id": job_id, "mode": "agent"}
        except Exception as exc:
            raise HTTPException(502, f"Agent error: {exc}")

    # ── direct mode (dev / uvicorn on host) ───────────────────────────────────
    ACTION_CMDS = {
        "git_pull":         [["git", "pull"]],
        "docker_restart":   [["docker", "compose", "restart"]],
        "docker_rebuild":   [["docker", "compose", "up", "-d", "--build"]],
        "pull_and_rebuild": [["git", "pull"], ["docker", "compose", "up", "-d", "--build"]],
    }
    job_id = str(uuid.uuid4())[:8]
    _jobs[job_id] = {
        "status": "pending", "action": req.action,
        "logs": [], "returncode": None,
        "_agent": False,
    }
    bg.add_task(_run_direct, job_id, ACTION_CMDS[req.action], PROJECT_ROOT)
    return {"job_id": job_id, "mode": "direct"}


@router.get("/job/{job_id}")
async def poll_job(job_id: str, cursor: int = 0, user=Depends(get_current_user)):
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")

    job = _jobs.get(job_id)
    if not job:
        raise HTTPException(404, "Job not found")

    # ── agent mode: fetch fresh lines from agent ──────────────────────────────
    if job.get("_agent"):
        try:
            async with httpx.AsyncClient(timeout=5) as c:
                r = await c.get(
                    f"{AGENT_BASE}/job/{job_id}?cursor={cursor}",
                    headers=_AGENT_HEADERS,
                )
            data = r.json()
            # sync status into local store
            _jobs[job_id]["status"]     = data["status"]
            _jobs[job_id]["returncode"] = data["returncode"]
            return {
                "status":     data["status"],
                "action":     job["action"],
                "returncode": data["returncode"],
                "new_lines":  data["new_lines"],
                "cursor":     data["cursor"],
            }
        except Exception as exc:
            return {
                "status": "error", "action": job["action"],
                "returncode": -1,
                "new_lines": [f"[Agent unreachable] {exc}\n"],
                "cursor": cursor,
            }

    # ── direct mode: serve from local store ───────────────────────────────────
    new_lines = job["logs"][cursor:]
    return {
        "status":     job["status"],
        "action":     job["action"],
        "returncode": job["returncode"],
        "new_lines":  new_lines,
        "cursor":     cursor + len(new_lines),
    }
