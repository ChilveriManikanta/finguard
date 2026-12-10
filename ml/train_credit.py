"""Give Me Some Credit pipeline. Run: python -m ml.train_credit"""
from __future__ import annotations
import pandas as pd
from sklearn.model_selection import train_test_split
from .common import ARTIFACTS, RAW, SEED, save_json
from .fairness import fairness_report
from .features import CREDIT_FEATURES, CREDIT_LABELS, CREDIT_RENAME, CREDIT_TARGET, CreditPreprocessor
from .pipeline import run_task, save_explain_pool


def load_credit() -> pd.DataFrame:
    path = RAW / "cs-training.csv"
    if not path.exists():
        raise SystemExit(f"Missing {path}. Download 'Give Me Some Credit' (cs-training.csv) into ml/data/raw/.")
    df = pd.read_csv(path)
    df = df.drop(columns=[c for c in df.columns if c.startswith("Unnamed")])
    df = df[df["age"] > 18].rename(columns=CREDIT_RENAME).reset_index(drop=True)   # row filter only: no statistics used
    return df


def main():
    df = load_credit()
    print(f"rows after age>18: {len(df):,}  default rate: {df[CREDIT_TARGET].mean():.2%}")
    X, y = df[CREDIT_FEATURES], df[CREDIT_TARGET]
    X_tmp, X_te, y_tmp, y_te = train_test_split(X, y, test_size=0.20, stratify=y, random_state=SEED)
    X_tr, X_va, y_tr, y_va = train_test_split(X_tmp, y_tmp, test_size=0.25, stratify=y_tmp, random_state=SEED)
    # Leakage-safe: p99 debt-ratio cap + imputation medians are learned from the TRAINING fold only
    pre = CreditPreprocessor().fit(X_tr)
    Ptr, Pva, Pte = pre.transform(X_tr), pre.transform(X_va), pre.transform(X_te)
    spw = float((y_tr == 0).sum() / (y_tr == 1).sum())
    info = {"train_rows": len(Ptr), "val_rows": len(Pva), "test_rows": len(Pte), "default_rate": float(y.mean()),
            "debt_ratio_p99_cap": pre.debt_cap_, "imputation_medians": pre.medians_, "scale_pos_weight": spw}
    print(info)
    _, report, pred = run_task("credit", Ptr, y_tr, Pva, y_va, Pte, y_te, spw=spw, labels=CREDIT_LABELS,
                               categorical_idx=[], extra_bundle={"preprocessor": pre}, split_info=info)
    fair = fairness_report(X_te["age"], y_te.to_numpy(), pred["p"], report["thresholds"]["decline"])
    save_json(fair, ARTIFACTS / "credit" / "fairness.json")
    print("fairness summary:", {k: (round(v, 3) if isinstance(v, float) else v) for k, v in fair["summary"].items() if k != "note"})
    save_explain_pool("credit", Pte, y_te)


if __name__ == "__main__":
    main()
