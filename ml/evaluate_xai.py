"""Explanation quality: SHAP-vs-LIME agreement, top-k removal fidelity, global importance.
Run: python -m ml.evaluate_xai [fraud|credit]"""
from __future__ import annotations
import sys
import joblib
import numpy as np
from .common import ARTIFACTS, save_json
from .xai import XAIEngine

KMAX = 5


def evaluate(task: str, n_cases: int = 120):
    bundle = joblib.load(ARTIFACTS / task / "bundle.joblib")
    pool = joblib.load(ARTIFACTS / task / "explain_pool.joblib")
    eng = XAIEngine(bundle)
    feats = bundle["features"]
    # global importance (mean |SHAP|) on a random held-out pool
    _, gv = eng.shap_values(pool["global"].to_numpy())
    gi = np.abs(gv).mean(0)
    glob = sorted(({"feature": f, "label": bundle["labels"][f], "importance": float(v)} for f, v in zip(feats, gi)),
                  key=lambda d: -d["importance"])
    # local agreement + fidelity on a balanced case pool
    cases = pool["cases"].to_numpy("float64")
    idx = np.random.RandomState(1).choice(len(cases), min(n_cases, len(cases)), replace=False)
    X = cases[idx]
    _, sv = eng.shap_values(X)
    rng = np.random.default_rng(0)
    agree, fid = [], {"shap": [], "lime": [], "random": []}
    for i in range(len(X)):
        lw = eng.lime_weights(X[i], num_samples=1000)
        agree.append(eng.agreement(sv[i], lw))
        for k, v in eng.fidelity_case(X[i], sv[i], lw, KMAX, rng).items():
            fid[k].append(v)
    mean_curve = {k: np.mean(v, axis=0).tolist() for k, v in fid.items()}
    base_p = np.mean([c[0] for c in fid["shap"]])
    res = {
        "task": task, "n_cases": int(len(X)), "global_importance": glob,
        "agreement": {k: float(np.mean([a[k] for a in agree])) for k in agree[0]},
        "agreement_spearman_std": float(np.std([a["spearman"] for a in agree])),
        "fidelity": {"k": list(range(KMAX + 1)), "mean_probability": mean_curve,
                     "mean_drop_at_k3": {k: float(base_p - v[3]) for k, v in mean_curve.items()},
                     "note": "Top-k features (by each method's ranking) are replaced by training medians; a faithful method "
                             "produces a faster probability drop than a random ranking."},
    }
    save_json(res, ARTIFACTS / task / "xai_eval.json")
    print(task, "agreement", {k: round(v, 3) for k, v in res["agreement"].items()},
          "drop@3", {k: round(v, 3) for k, v in res["fidelity"]["mean_drop_at_k3"].items()})


if __name__ == "__main__":
    for t in (sys.argv[1:] or ["fraud", "credit"]):
        evaluate(t)
