"""
Env-configurable cache layer.

Toggled entirely by `.env`:
  REDIS_ENABLED=true   -> Redis backend (redis.asyncio)
  REDIS_ENABLED=false  -> in-process memory backend (TTL-aware)

The point of the fallback: the monolith runs with **zero infra** in dev. If
REDIS_ENABLED=true but the connection fails at startup, we log a warning and fall
back to the memory backend rather than crashing the app.

All keys are namespaced under `CACHE_KEY_PREFIX` (default "gfp:") so we never read
or delete keys that don't belong to us — `clear()`/`delete_prefix()` only ever touch
our namespace, and we never call Redis FLUSHDB.

Usage
-----
    from app.core.cache import cache

    await cache.set("masters:financial_years", data, ttl=300)
    data = await cache.get("masters:financial_years")           # None on miss
    data = await cache.get_or_set("code:UOM", loader, ttl=600)  # loader may be sync or async
    await cache.delete("masters:financial_years")
    await cache.delete_prefix("masters:")                        # invalidate a whole group

Note: get() returns None both for a miss and for a stored `null`. Cache values that
you need to distinguish from "absent" should wrap the payload (e.g. {"v": None}).
"""
from __future__ import annotations

import asyncio
import inspect
import json
import logging
import time
from typing import Any, Awaitable, Callable, Optional, Union

from app.core.config import settings

logger = logging.getLogger(__name__)


def _dumps(value: Any) -> str:
    return json.dumps(value, default=str, separators=(",", ":"))


def _loads(raw: Optional[str]) -> Any:
    if raw is None:
        return None
    return json.loads(raw)


# ─────────────────────────────────────────────────────────────────────────────
# Backends — each stores/returns already-serialized str values under full keys.
# ─────────────────────────────────────────────────────────────────────────────
class _MemoryBackend:
    """In-process dict with TTL. Used when Redis is disabled or unreachable."""

    name = "memory"

    def __init__(self) -> None:
        self._store: dict[str, tuple[str, Optional[float]]] = {}

    async def get(self, key: str) -> Optional[str]:
        item = self._store.get(key)
        if item is None:
            return None
        raw, exp = item
        if exp is not None and exp < time.time():
            self._store.pop(key, None)
            return None
        return raw

    async def set(self, key: str, raw: str, ttl: Optional[int]) -> None:
        exp = time.time() + ttl if ttl else None
        self._store[key] = (raw, exp)

    async def delete(self, key: str) -> None:
        self._store.pop(key, None)

    async def delete_prefix(self, prefix: str) -> None:
        for k in [k for k in self._store if k.startswith(prefix)]:
            self._store.pop(k, None)

    async def ping(self) -> bool:
        return True

    async def close(self) -> None:
        self._store.clear()


class _RedisBackend:
    """redis.asyncio client with decode_responses=True (values come back as str)."""

    name = "redis"

    def __init__(self, client: Any) -> None:
        self._r = client

    async def get(self, key: str) -> Optional[str]:
        return await self._r.get(key)

    async def set(self, key: str, raw: str, ttl: Optional[int]) -> None:
        # ex=None means no expiry
        await self._r.set(key, raw, ex=ttl or None)

    async def delete(self, key: str) -> None:
        await self._r.delete(key)

    async def delete_prefix(self, prefix: str) -> None:
        # SCAN (non-blocking) rather than KEYS; only within our namespace.
        async for k in self._r.scan_iter(match=f"{prefix}*", count=500):
            await self._r.delete(k)

    async def ping(self) -> bool:
        return bool(await self._r.ping())

    async def close(self) -> None:
        # redis>=5 async client
        try:
            await self._r.aclose()
        except AttributeError:  # older client
            await self._r.close()


# ─────────────────────────────────────────────────────────────────────────────
# Facade — the single object the app imports. Namespacing + (de)serialization.
# ─────────────────────────────────────────────────────────────────────────────
class Cache:
    def __init__(self) -> None:
        self._backend: Union[_MemoryBackend, _RedisBackend] = _MemoryBackend()

    @property
    def backend_name(self) -> str:
        return self._backend.name

    @property
    def enabled(self) -> bool:
        return isinstance(self._backend, _RedisBackend)

    def _k(self, key: str) -> str:
        return f"{settings.CACHE_KEY_PREFIX}{key}"

    async def get(self, key: str) -> Any:
        raw = await self._backend.get(self._k(key))
        return _loads(raw)

    async def set(self, key: str, value: Any, ttl: Optional[int] = None) -> None:
        if ttl is None:
            ttl = settings.CACHE_TTL_DEFAULT
        await self._backend.set(self._k(key), _dumps(value), ttl=ttl)

    async def delete(self, key: str) -> None:
        await self._backend.delete(self._k(key))

    async def delete_prefix(self, prefix: str) -> None:
        await self._backend.delete_prefix(self._k(prefix))

    async def get_or_set(
        self,
        key: str,
        factory: Callable[[], Union[Any, Awaitable[Any]]],
        ttl: Optional[int] = None,
    ) -> Any:
        """Return the cached value, or compute via `factory` (sync or async), store, return."""
        cached = await self.get(key)
        if cached is not None:
            return cached
        result = factory()
        if inspect.isawaitable(result):
            result = await result
        await self.set(key, result, ttl=ttl)
        return result

    async def ping(self) -> bool:
        try:
            return await self._backend.ping()
        except Exception:
            return False

    # Lifecycle -----------------------------------------------------------------
    async def _use_redis(self, client: Any) -> None:
        self._backend = _RedisBackend(client)

    async def close(self) -> None:
        try:
            await self._backend.close()
        except Exception:  # pragma: no cover — shutdown best-effort
            pass


# The single shared instance.
cache = Cache()


async def init_cache() -> None:
    """Called on app startup. Connects Redis if enabled; else stays on memory."""
    if not settings.REDIS_ENABLED:
        logger.info("Cache: Redis disabled — using in-process memory backend")
        return
    try:
        import redis.asyncio as aioredis

        client = aioredis.from_url(
            settings.REDIS_URL,
            password=settings.REDIS_PASSWORD or None,
            encoding="utf-8",
            decode_responses=True,
        )
        await client.ping()
        await cache._use_redis(client)
        logger.info("Cache: connected to Redis (%s)", settings.REDIS_URL)
    except Exception as e:
        logger.warning(
            "Cache: REDIS_ENABLED=true but connection failed (%s) — "
            "falling back to in-process memory backend",
            e,
        )


async def close_cache() -> None:
    """Called on app shutdown."""
    await cache.close()
