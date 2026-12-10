"""PaySim fraud pipeline. Run: python -m ml.train_fraud"""
from __future__ import annotations
import joblib
import numpy as np
import pandas as pd
from sklearn.model_selection import train_test_split
from .common import PROCESSED, RAW, SEED
from .features import FRAUD_FEATURES, FRAUD_LABELS, engineer_fraud
from .pipeline import run_task, save_explain_pool

N_LEGIT_TRAIN = 200_000
USECOLS = ["step", "type", "amount", "oldbalanceOrg", "newbalanceOrig", "oldbalanceDest", "newbalanceDest", "isFraud"]


def load_fraud() -> pd.DataFrame:
    """TRANSFER + CASH_OUT only; identifiers and isFlaggedFraud are never read. Cached after first run."""
    cache = PROCESSED / "fraud_features.joblib"
    if cache.exists():
        return joblib.load(cache)
    path = RAW / "paysim.csv"
    if not path.exists():
        raise SystemExit(f"Missing {path}. Place PaySim's paysim.csv in ml/data/raw/ (Kaggle: 'Synthetic Financial Datasets For Fraud Detection').")
    parts = []
    for ch in pd.read_csv(path, usecols=USECOLS, chunksize=500_000):
        ch = ch[ch["type"].isin(["TRANSFER", "CASH_OUT"])]
        f = engineer_fraud(ch.assign(hour_of_day=ch["step"] % 24))
        f["isFraud"] = ch["isFraud"].astype("int8").values
        parts.append(f)
    df = pd.concat(parts, ignore_index=True)
    PROCESSED.mkdir(parents=True, exist_ok=True)
    joblib.dump(df, cache, compress=3)
    return df


def main():
    df = load_fraud()
    print(f"filtered rows: {len(df):,}  fraud: {int(df.isFraud.sum()):,} ({df.isFraud.mean():.3%})")
    X, y = df[FRAUD_FEATURES], df["isFraud"]
    # 60/20/20 stratified split on the REAL distribution. Val/test keep the true ~0.3% fraud rate.
    X_tmp, X_te, y_tmp, y_te = train_test_split(X, y, test_size=0.20, stratify=y, random_state=SEED)
    X_tr, X_va, y_tr, y_va = train_test_split(X_tmp, y_tmp, test_size=0.25, stratify=y_tmp, random_state=SEED)
    # Undersample legitimate rows ONLY inside the training split (no leakage into val/test)
    fraud_idx = y_tr[y_tr == 1].index
    legit_idx = y_tr[y_tr == 0].sample(min(N_LEGIT_TRAIN, int((y_tr == 0).sum())), random_state=SEED).index
    keep = fraud_idx.union(legit_idx)
    X_trs, y_trs = X_tr.loc[keep].sample(frac=1, random_state=SEED), y_tr.loc[keep].sample(frac=1, random_state=SEED)
    info = {"train_rows_after_undersampling": len(X_trs), "train_fraud_rate": float(y_trs.mean()),
            "val_rows": len(X_va), "val_fraud_rate": float(y_va.mean()), "test_rows": len(X_te),
            "test_fraud_rate": float(y_te.mean()), "note": "Val/test are NOT resampled: precision is measured at the realistic base rate."}
    print(info)
    _, _, _ = run_task("fraud", X_trs, y_trs, X_va, y_va, X_te, y_te, spw=1.0, labels=FRAUD_LABELS,
                       categorical_idx=[0], split_info=info)
    save_explain_pool("fraud", X_te, y_te)


if __name__ == "__main__":
    main()
