"""Age-group fairness metrics for the credit model."""
from __future__ import annotations
import numpy as np
import pandas as pd
from sklearn.metrics import roc_auc_score

AGE_BINS = [18, 30, 45, 60, 200]
AGE_LABELS = ["18-29", "30-44", "45-59", "60+"]


def age_group(age: pd.Series) -> pd.Series:
    return pd.cut(age, bins=AGE_BINS, labels=AGE_LABELS, right=False)


def fairness_report(age: pd.Series, y: np.ndarray, p: np.ndarray, thr: float) -> dict:
    g = age_group(age).astype(str).to_numpy()
    y, pred = np.asarray(y), (np.asarray(p) >= thr).astype(int)
    rows = []
    for lab in AGE_LABELS:
        m = g == lab
        if m.sum() == 0:
            continue
        yy, pp = y[m], pred[m]
        pos, neg = (yy == 1).sum(), (yy == 0).sum()
        rows.append({
            "group": lab, "n": int(m.sum()), "base_rate": float(yy.mean()),
            "flag_rate": float(pp.mean()),                                        # share flagged high-risk
            "tpr": float(pp[yy == 1].mean()) if pos else None,                    # recall on true defaulters
            "fpr": float(pp[yy == 0].mean()) if neg else None,                    # good borrowers wrongly flagged
            "precision": float(yy[pp == 1].mean()) if pp.sum() else None,
            "auc": float(roc_auc_score(yy, np.asarray(p)[m])) if pos and neg else None,
        })
    fr = [r["flag_rate"] for r in rows]
    tp = [r["tpr"] for r in rows if r["tpr"] is not None]
    fp = [r["fpr"] for r in rows if r["fpr"] is not None]
    summary = {
        "demographic_parity_diff": max(fr) - min(fr),
        "disparate_impact_ratio": (min(fr) / max(fr)) if max(fr) > 0 else None,   # 4/5ths rule: >= 0.8
        "equal_opportunity_diff": max(tp) - min(tp), "fpr_diff": max(fp) - min(fp),
        "threshold": float(thr),
        "note": "Age is a model feature. Differences in flag rate partly reflect genuine base-rate differences; "
                "review equal-opportunity and FPR gaps before any production use.",
    }
    return {"groups": rows, "summary": summary}
