"""Train LR / RF / XGBoost for one task, calibrate + tune thresholds on validation, evaluate on test."""
from __future__ import annotations
import time
import joblib
import numpy as np
import pandas as pd
from .common import (ARTIFACTS, MODEL_VERSION, PlattCalibrator, curve_points, evaluate, make_models,
                     recall_threshold, save_json, tune_threshold)


def run_task(task: str, Xtr, ytr, Xva, yva, Xte, yte, *, spw: float, labels: dict, categorical_idx: list[int],
             extra_bundle: dict | None = None, split_info: dict | None = None, rng_seed: int = 42):
    out_dir = ARTIFACTS / task
    out_dir.mkdir(parents=True, exist_ok=True)
    report = {"task": task, "split": split_info or {}, "models": {}}
    feats = list(Xtr.columns)
    bundle = None
    preds_test = {}
    for name, est in make_models(spw).items():
        t0 = time.time()
        est.fit(Xtr, ytr)
        p_va, p_te = est.predict_proba(Xva)[:, 1], est.predict_proba(Xte)[:, 1]
        cal = PlattCalibrator().fit(p_va, yva)
        c_va, c_te = cal.predict(p_va), cal.predict(p_te)
        thr = tune_threshold(yva, c_va)
        m = {"tuned": evaluate(yte, c_te, thr), "at_0.5": evaluate(yte, c_te, 0.5),
             "uncalibrated_brier": float(((p_te - yte) ** 2).mean()), "fit_seconds": round(time.time() - t0, 1)}
        if name == "xgboost":
            m["curves"] = {"roc": curve_points(yte, c_te, "roc"), "pr": curve_points(yte, c_te, "pr")}
            decision_thr = thr
            if task == "fraud":
                review = min(recall_threshold(yva, c_va, 0.99), thr * 0.5)
                thresholds = {"block": thr, "review": max(review, 1e-4)}
            else:
                thresholds = {"decline": thr, "approve": thr * 0.5}
            bundle = {
                "task": task, "model": est, "features": feats, "labels": labels, "calibrator": cal,
                "thresholds": thresholds, "background_median": Xtr.median().tolist(),
                "lime_background": Xtr.sample(min(3000, len(Xtr)), random_state=rng_seed).to_numpy("float64"),
                "categorical_idx": categorical_idx, "version": MODEL_VERSION,
                "trained_at": time.strftime("%Y-%m-%dT%H:%M:%S"), **(extra_bundle or {}),
            }
            report["thresholds"] = thresholds
            preds_test = {"p": c_te}
        joblib.dump(est, out_dir / f"{name}.joblib", compress=3)
        report["models"][name] = m
        t = m["tuned"]
        print(f"[{task}] {name:20s} ROC {t['roc_auc']:.4f} PR {t['pr_auc']:.4f} P {t['precision']:.3f} "
              f"R {t['recall']:.3f} F1 {t['f1']:.3f} KS {t['ks']:.3f} Gini {t['gini']:.3f} thr {t['threshold']:.4f} ({m['fit_seconds']}s)")
    joblib.dump(bundle, out_dir / "bundle.joblib", compress=3)
    report["deployed_model"] = "xgboost"
    report["version"] = MODEL_VERSION
    save_json(report, out_dir / "metrics.json")
    return bundle, report, preds_test


def save_explain_pool(task: str, X: pd.DataFrame, y: pd.Series, n_pos: int = 100, n_neg: int = 100, n_global: int = 1500):
    """Small held-out pools used by evaluate_xai.py (balanced case pool + random global pool)."""
    rs = np.random.RandomState(0)
    pos, neg = X[y.values == 1], X[y.values == 0]
    cases = pd.concat([pos.sample(min(n_pos, len(pos)), random_state=0), neg.sample(n_neg, random_state=0)])
    cases_y = np.r_[np.ones(min(n_pos, len(pos))), np.zeros(n_neg)]
    glob = X.iloc[rs.choice(len(X), min(n_global, len(X)), replace=False)]
    joblib.dump({"cases": cases, "cases_y": cases_y, "global": glob}, ARTIFACTS / task / "explain_pool.joblib")
