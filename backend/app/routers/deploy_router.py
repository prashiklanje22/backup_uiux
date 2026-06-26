"""
Deploy control router — git pull + docker rebuild from the admin UI.
Runs commands on the host machine (dev/uvicorn mode).
"""
from __future__ import annotations

import asyncio
import uuid
from pathlib import Path

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from pydantic import BaseModel

from app.core.auth import get_current_user

router = APIRouter(prefix="/admin/deploy", tags=["deploy"])

# Project root:  .../gfp/backend/app/routers → up 4 levels → .../gfp
PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent.parent

# In-memory job store — lives for the duration of the process
_jobs: dict[str, dict] = {}


# ─── helpers ──────────────────────────────────────────────────────────────────

async def _run_job(job_id: str, cmds: list[list[str]], cwd: Path) -> None:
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
            assert proc.stdout is not None
            async for raw in proc.stdout:
                _jobs[job_id]["logs"].append(raw.decode(errors="replace"))
            await proc.wait()
            _jobs[job_id]["returncode"] = proc.returncode
            if proc.returncode != 0:
                _jobs[job_id]["status"] = "error"
                _jobs[job_id]["logs"].append(
                    f"\n[FAILED] exit code {proc.returncode}\n"
                )
                return
        except Exception as exc:
            _jobs[job_id]["status"] = "error"
            _jobs[job_id]["logs"].append(f"[ERROR] {exc}\n")
            return
    _jobs[job_id]["status"] = "done"
    _jobs[job_id]["logs"].append("\n[COMPLETED SUCCESSFULLY]\n")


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

    # ahead / behind vs upstream (best-effort, no network call)
    ahead_behind = _run_sync(
        ["git", "rev-list", "--left-right", "--count", "HEAD...@{upstream}"],
        PROJECT_ROOT,
    )
    ahead, behind = 0, 0
    if "\t" in ahead_behind:
        a, b = ahead_behind.split("\t")
        ahead, behind = int(a or 0), int(b or 0)

    # docker containers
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

    return {
        "project_root": str(PROJECT_ROOT),
        "git_branch":      branch or "unknown",
        "git_last_commit": last_commit or "no commits",
        "git_status":      git_status,
        "remote_url":      remote_url,
        "commits_ahead":   ahead,
        "commits_behind":  behind,
        "docker_containers": containers,
    }


class StartRequest(BaseModel):
    action: str  # git_pull | docker_rebuild | pull_and_rebuild


@router.post("/start")
async def start_job(
    req: StartRequest,
    bg: BackgroundTasks,
    user=Depends(get_current_user),
):
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")

    ACTION_CMDS: dict[str, list[list[str]]] = {
        "git_pull":          [["git", "pull"]],
        "docker_rebuild":    [["docker", "compose", "up", "-d", "--build"]],
        "pull_and_rebuild":  [["git", "pull"], ["docker", "compose", "up", "-d", "--build"]],
    }
    cmds = ACTION_CMDS.get(req.action)
    if not cmds:
        raise HTTPException(400, f"Unknown action: {req.action}")

    job_id = str(uuid.uuid4())[:8]
    _jobs[job_id] = {
        "status": "pending",
        "action": req.action,
        "logs":   [],
        "returncode": None,
    }
    bg.add_task(_run_job, job_id, cmds, PROJECT_ROOT)
    return {"job_id": job_id}


@router.get("/job/{job_id}")
async def poll_job(job_id: str, cursor: int = 0, user=Depends(get_current_user)):
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")
    job = _jobs.get(job_id)
    if not job:
        raise HTTPException(404, "Job not found")

    new_lines = job["logs"][cursor:]
    return {
        "status":     job["status"],
        "action":     job["action"],
        "returncode": job["returncode"],
        "new_lines":  new_lines,
        "cursor":     cursor + len(new_lines),
    }


@router.get("/jobs")
async def list_jobs(user=Depends(get_current_user)):
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")
    return [
        {"job_id": jid, "status": j["status"], "action": j["action"]}
        for jid, j in reversed(list(_jobs.items()))
    ]
