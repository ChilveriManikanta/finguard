"""Inference: raw input -> calibrated probability, decision, SHAP contributions, narrative."""
from __future__ import annotations
import math
import numpy as np
import pandas as pd
from ml.features import CREDIT_FEATURES, FRAUD_FEATURES, engineer_fraud
from . import narrative
from .counterfactual import find_counterfactuals
from .model_store import store


class ModelNotReady(RuntimeError):
    pass


def _bundle(task: str):
    if not store.ready(task):
        raise ModelNotReady(f"{task} model artifacts not found. Run `python -m ml.train_all` first.")
    return store.bundles[task], store.engines[task]


# ------------------------------------------------------------------ fraud
def fraud_features(inp: dict) -> pd.DataFrame:
    return engineer_fraud(pd.DataFrame([{**inp, "hour_of_day": inp.get("hour_of_day", 0)}]))


def _contribs(feats: list[str], labels: dict, x: np.ndarray, sv: np.ndarray, lime: np.ndarray | None = None) -> list[dict]:
    rows = [{"feature": f, "label": labels[f], "value": float(x[i]), "shap": float(sv[i]),
             "lime": None if lime is None else float(lime[i])} for i, f in enumerate(feats)]
    return sorted(rows, key=lambda r: -abs(r["shap"]))


def predict_fraud(inp: dict, block_threshold: float | None = None) -> dict:
    b, eng = _bundle("fraud")
    X = fraud_features(inp)[FRAUD_FEATURES]
    x = X.to_numpy("float64")[0]
    raw = float(eng.proba(x.reshape(1, -1))[0])
    p = float(b["calibrator"].predict([raw])[0])
    base, sv = eng.shap_values(x.reshape(1, -1))
    th = b["thresholds"]
    block = float(block_threshold) if block_threshold else th["block"]
    review = min(th["review"], block * 0.5)
    decision = "BLOCK" if p >= block else "REVIEW" if p >= review else "ALLOW"
    risk = "High" if decision == "BLOCK" else "Medium" if decision == "REVIEW" else "Low"
    contribs = _contribs(b["features"], b["labels"], x, sv[0])
    return {"kind": "fraud", "probability": p, "raw_probability": raw, "decision": decision, "risk_level": risk, "score": None,
            "threshold": block, "thresholds": {"review": review, "block": block, "default_block": th["block"]},
            "base_value": base, "contributions": contribs, "narrative": narrative.fraud_narrative(decision, p, contribs),
            "model_version": b["version"], "features": x.tolist()}


# ------------------------------------------------------------------ credit
def to_score(pd_: float) -> int:
    pd_ = min(max(pd_, 1e-4), 1 - 1e-4)
    odds = (1 - pd_) / pd_
    return int(round(min(850, max(300, 600 + 20 / math.log(2) * (math.log(odds) - math.log(50))))))


def tier(pd_: float) -> str:
    return "Low" if pd_ < 0.05 else "Moderate" if pd_ < 0.12 else "High" if pd_ < 0.25 else "Very high"


def credit_features(inp: dict) -> np.ndarray:
    b, _ = _bundle("credit")
    df = pd.DataFrame([{c: inp.get(c) for c in CREDIT_FEATURES}]).astype("float64")
    return b["preprocessor"].transform(df)[CREDIT_FEATURES].to_numpy("float64")[0]


def predict_credit(inp: dict, with_counterfactuals: bool = False) -> dict:
    b, eng = _bundle("credit")
    x = credit_features(inp)
    raw = float(eng.proba(x.reshape(1, -1))[0])
    p = float(b["calibrator"].predict([raw])[0])
    base, sv = eng.shap_values(x.reshape(1, -1))
    th = b["thresholds"]
    decision = "DECLINE" if p >= th["decline"] else "REFER" if p >= th["approve"] else "APPROVE"
    contribs = _contribs(b["features"], b["labels"], x, sv[0])
    score = to_score(p)
    out = {"kind": "credit", "probability": p, "raw_probability": raw, "decision": decision, "risk_level": tier(p), "score": score,
           "threshold": th["decline"], "thresholds": {"approve": th["approve"], "decline": th["decline"]},
           "base_value": base, "contributions": contribs, "reason_codes": narrative.reason_codes(contribs),
           "narrative": narrative.credit_narrative(decision, p, score, tier(p), contribs),
           "model_version": b["version"], "features": x.tolist()}
    if with_counterfactuals:
        out["counterfactuals"] = counterfactuals(x)
    return out


def counterfactuals(x: np.ndarray) -> list[dict]:
    b, eng = _bundle("credit")
    pred = lambda M: b["calibrator"].predict(eng.proba(M))
    return find_counterfactuals(x, b["features"], pred, to_score, target=b["thresholds"]["approve"])
