"""
Form save hook registry.

Register async handlers that fire after a form record is created or updated.
Handlers run inside the same DB session as the save — if a handler raises,
the whole transaction rolls back (stock record + inventory rows together).

Usage in app/hooks/your_hook.py:
    from app.core.hook_registry import register

    async def after_stock_create(db, record):
        ...

    register("stock", "after_create", after_stock_create)

Supported events: "after_create", "after_update"
"""
from __future__ import annotations
from typing import Callable, Awaitable
from collections import defaultdict

_registry: dict[tuple[str, str], list[Callable]] = defaultdict(list)


def register(form_code: str, event: str, fn: Callable[..., Awaitable]) -> None:
    """Register an async hook for a form + event pair."""
    _registry[(form_code, event)].append(fn)


async def run_hooks(form_code: str, event: str, db, record) -> None:
    """Run all registered hooks for the given form and event (no-op if none)."""
    for fn in _registry.get((form_code, event), []):
        await fn(db, record)
