from __future__ import annotations
import json
import threading
import joblib
from ml.common import ARTIFACTS
from ml.xai import XAIEngine


class ModelStore:
    """Loads versioned artifacts once; exposes bundle + XAI engine per task."""
    def __init__(self):
        self.bundles: dict = {}
        self.engines: dict[str, XAIEngine] = {}
        self._lock = threading.Lock()

    def load(self):
        for task in ("fraud", "credit"):
            p = ARTIFACTS / task / "bundle.joblib"
            if p.exists():
                self.bundles[task] = joblib.load(p)
                self.engines[task] = XAIEngine(self.bundles[task])

    def ready(self, task: str) -> bool:
        return task in self.bundles

    def json(self, task: str, name: str):
        p = ARTIFACTS / task / name
        return json.loads(p.read_text()) if p.exists() else None


store = ModelStore()
