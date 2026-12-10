"""Metrics, calibration, threshold tuning and model factory shared by fraud + credit training."""
from __future__ import annotations
import json
from pathlib import Path
import numpy as np
from scipy.special import logit, expit
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (average_precision_score, brier_score_loss, confusion_matrix, f1_score,
                             precision_recall_curve, precision_score, recall_score, roc_auc_score, roc_curve)
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import FunctionTransformer, StandardScaler
from xgboost import XGBClassifier

ROOT = Path(__file__).resolve().parent
ARTIFACTS = ROOT / "artifacts"
RAW = ROOT / "data" / "raw"
PROCESSED = ROOT / "data" / "processed"
SEED = 42
MODEL_VERSION = "1.0.0"


def signed_log1p(x):
    x = np.asarray(x, dtype="float64")
    return np.sign(x) * np.log1p(np.abs(x))


def make_models(scale_pos_weight: float = 1.0) -> dict:
    """Logistic Regression (scaled baseline), Random Forest, XGBoost."""
    return {
        "logistic_regression": Pipeline([
            ("log", FunctionTransformer(signed_log1p)), ("scale", StandardScaler()),
            ("clf", LogisticRegression(max_iter=1000, class_weight="balanced", C=1.0))]),
        "random_forest": RandomForestClassifier(
            n_estimators=120, max_depth=12, min_samples_leaf=5, max_features="sqrt",
            class_weight="balanced_subsample", n_jobs=-1, random_state=SEED),
        "xgboost": XGBClassifier(
            n_estimators=300, max_depth=5, learning_rate=0.08, subsample=0.9, colsample_bytree=0.9,
            min_child_weight=3, scale_pos_weight=scale_pos_weight, eval_metric="logloss",
            tree_method="hist", n_jobs=-1, random_state=SEED),
    }


class PlattCalibrator:
    """Sigmoid calibration on logit(raw_prob); fit on the validation split only."""
    def fit(self, p, y):
        z = logit(np.clip(p, 1e-6, 1 - 1e-6)).reshape(-1, 1)
        self.lr_ = LogisticRegression(C=1e6, max_iter=500).fit(z, y)
        return self

    def predict(self, p):
        z = logit(np.clip(np.asarray(p, dtype="float64"), 1e-6, 1 - 1e-6)).reshape(-1, 1)
        return self.lr_.predict_proba(z)[:, 1]


def ks_statistic(y, p) -> float:
    fpr, tpr, _ = roc_curve(y, p)
    return float(np.max(tpr - fpr))


def tune_threshold(y, p, beta: float = 1.0) -> float:
    """Threshold maximising F-beta on validation data (never a blind 0.5)."""
    prec, rec, thr = precision_recall_curve(y, p)
    prec, rec = prec[:-1], rec[:-1]
    fb = (1 + beta**2) * prec * rec / np.clip(beta**2 * prec + rec, 1e-12, None)
    return float(thr[int(np.nanargmax(fb))])


def recall_threshold(y, p, target: float) -> float:
    """Largest threshold that still achieves recall >= target."""
    _, rec, thr = precision_recall_curve(y, p)
    ok = np.where(rec[:-1] >= target)[0]
    return float(thr[ok[-1]]) if len(ok) else float(thr[0])


def evaluate(y, p, thr: float) -> dict:
    y = np.asarray(y)
    pred = (p >= thr).astype(int)
    tn, fp, fn, tp = confusion_matrix(y, pred, labels=[0, 1]).ravel()
    auc = roc_auc_score(y, p)
    return {
        "threshold": round(float(thr), 6), "roc_auc": float(auc), "pr_auc": float(average_precision_score(y, p)),
        "precision": float(precision_score(y, pred, zero_division=0)), "recall": float(recall_score(y, pred)),
        "f1": float(f1_score(y, pred)), "ks": ks_statistic(y, p), "gini": float(2 * auc - 1),
        "brier": float(brier_score_loss(y, p)),
        "confusion": {"tn": int(tn), "fp": int(fp), "fn": int(fn), "tp": int(tp)},
    }


def curve_points(y, p, kind: str, n: int = 60) -> list[dict]:
    if kind == "roc":
        a, b, _ = roc_curve(y, p); xs, ys = a, b
    else:
        pr, rc, _ = precision_recall_curve(y, p); xs, ys = rc, pr
    idx = np.unique(np.linspace(0, len(xs) - 1, n).astype(int))
    return [{"x": round(float(xs[i]), 5), "y": round(float(ys[i]), 5)} for i in idx]


def save_json(obj, path: Path):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, indent=2))
