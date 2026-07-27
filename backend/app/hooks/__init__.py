"""
Form save hooks — loaded at startup via app/main.py.

Add one file per form that needs custom post-save logic.
Each file registers its handlers with hook_registry.register().

Example: to add a hook for the "stock" form, create app/hooks/stock_hooks.py
and register handlers at module import time.
"""
# Import hook modules here so they self-register on startup.
# Example:
# from app.hooks import stock_hooks  # noqa: F401
from app.hooks import budget_ledger_hook  # noqa: F401 — budget approve → lock + ledger
