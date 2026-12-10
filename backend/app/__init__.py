import sys
from pathlib import Path

_BACKEND = Path(__file__).resolve().parents[1]
_ROOT = _BACKEND.parent
for p in (str(_BACKEND), str(_ROOT)):          # `db` (backend/db) and `ml` (repo root) become importable
    if p not in sys.path:
        sys.path.insert(0, p)
