"""Actionable counterfactuals for credit: smallest changes to mutable features that reach the approval threshold.
Grid search over utilisation, debt ratio, income and open lines (single + paired changes), minimising a normalised
change cost. Immutable facts (age, payment history, dependents) are never altered."""
from __future__ import annotations
import itertools
import numpy as np
from ml.features import CREDIT_LABELS


def _below(a: np.ndarray, x: float) -> np.ndarray:
    a = np.unique(np.round(a, 3))
    return a[a < x]


def _grid(feature: str, x: float) -> np.ndarray:
    if feature == "utilization":
        return _below(np.r_[np.linspace(max(x * 0.2, 0.02), x, 9)[:-1], 0.3, 0.1, 0.05], x)
    if feature == "debt_ratio":
        return _below(np.r_[np.linspace(max(x * 0.3, 0.05), x, 8)[:-1], 0.35, 0.2], x)
    if feature == "income":
        return np.round(x * np.array([1.1, 1.25, 1.5, 2.0, 3.0]), 0)
    if feature == "open_lines":
        return np.array([v for v in (x - 4, x - 2, x - 1) if v >= 0])
    return np.array([])

_SCALE = {"utilization": 1.0, "debt_ratio": 1.0, "open_lines": 10.0}


def _cost(feature: str, old: float, new: float) -> float:
    if feature == "income":
        return abs(new - old) / max(old, 1000.0) * 0.6
    return abs(new - old) / _SCALE[feature]


def find_counterfactuals(x: np.ndarray, features: list[str], predict_pd, to_score, target: float, k: int = 3) -> list[dict]:
    """x: 1-D feature vector (post-preprocessing). predict_pd: (n,d) -> calibrated PDs."""
    idx = {f: i for i, f in enumerate(features)}
    cur = float(predict_pd(x.reshape(1, -1))[0])
    if cur < target:
        return []
    levers = ["utilization", "debt_ratio", "income", "open_lines"]
    cands: list[tuple[tuple[str, float], ...]] = []
    for f in levers:
        cands += [((f, float(v)),) for v in _grid(f, x[idx[f]])]
    for a, b in itertools.combinations(levers[:3], 2):
        for va, vb in itertools.product(_grid(a, x[idx[a]]), _grid(b, x[idx[b]])):
            cands.append(((a, float(va)), (b, float(vb))))
    if not cands:
        return []
    M = np.tile(x, (len(cands), 1))
    for r, ch in enumerate(cands):
        for f, v in ch:
            M[r, idx[f]] = v
    pds = predict_pd(M)
    rows = []
    for r, ch in enumerate(cands):
        cost = sum(_cost(f, x[idx[f]], v) for f, v in ch)
        rows.append((pds[r] < target, cost, pds[r], ch))
    ok = sorted([r for r in rows if r[0]], key=lambda r: r[1])
    pool = ok[:k] if ok else sorted(rows, key=lambda r: r[2])[:k]
    out = []
    for hit, cost, p, ch in pool:
        out.append({"achieves_target": bool(hit), "new_probability": float(p), "new_score": int(to_score(p)),
                    "effort": round(float(cost), 3),
                    "changes": [{"feature": f, "label": CREDIT_LABELS[f], "from": float(x[idx[f]]), "to": float(v)} for f, v in ch]})
    return out
