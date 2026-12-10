"""Shared feature definitions + leakage-safe preprocessing (used by training AND the API)."""
from __future__ import annotations
import numpy as np
import pandas as pd

# ------------------------------------------------------------------ FRAUD
FRAUD_RAW = ["type", "amount", "oldbalanceOrg", "newbalanceOrig", "oldbalanceDest", "newbalanceDest", "hour_of_day"]
FRAUD_FEATURES = [
    "type_transfer", "amount", "oldbalanceOrg", "newbalanceOrig", "oldbalanceDest", "newbalanceDest",
    "hour_of_day", "amount_to_balance_orig", "orig_balance_delta", "dest_balance_delta",
    "orig_balance_error", "dest_balance_error",
]
FRAUD_LABELS = {
    "type_transfer": "Type = TRANSFER", "amount": "Amount", "oldbalanceOrg": "Sender balance (before)",
    "newbalanceOrig": "Sender balance (after)", "oldbalanceDest": "Recipient balance (before)",
    "newbalanceDest": "Recipient balance (after)", "hour_of_day": "Hour of day",
    "amount_to_balance_orig": "Amount ÷ sender balance", "orig_balance_delta": "Sender balance change",
    "dest_balance_delta": "Recipient balance change", "orig_balance_error": "Sender ledger mismatch",
    "dest_balance_error": "Recipient ledger mismatch",
}

def engineer_fraud(df: pd.DataFrame) -> pd.DataFrame:
    """Raw PaySim-style columns -> model features. Needs `type` (str) and `hour_of_day` or `step`."""
    out = pd.DataFrame(index=df.index)
    hour = df["hour_of_day"] if "hour_of_day" in df else df["step"] % 24
    out["type_transfer"] = (df["type"].astype(str).str.upper() == "TRANSFER").astype("float32")
    for c in ["amount", "oldbalanceOrg", "newbalanceOrig", "oldbalanceDest", "newbalanceDest"]:
        out[c] = df[c].astype("float32")
    out["hour_of_day"] = hour.astype("float32")
    out["amount_to_balance_orig"] = (out["amount"] / (out["oldbalanceOrg"] + 1.0)).clip(0, 1e3).astype("float32")
    out["orig_balance_delta"] = out["newbalanceOrig"] - out["oldbalanceOrg"]
    out["dest_balance_delta"] = out["newbalanceDest"] - out["oldbalanceDest"]
    out["orig_balance_error"] = out["oldbalanceOrg"] - out["amount"] - out["newbalanceOrig"]
    out["dest_balance_error"] = out["oldbalanceDest"] + out["amount"] - out["newbalanceDest"]
    return out[FRAUD_FEATURES]

# ------------------------------------------------------------------ CREDIT
CREDIT_RENAME = {
    "RevolvingUtilizationOfUnsecuredLines": "utilization", "age": "age",
    "NumberOfTime30-59DaysPastDueNotWorse": "late_30_59", "DebtRatio": "debt_ratio",
    "MonthlyIncome": "income", "NumberOfOpenCreditLinesAndLoans": "open_lines",
    "NumberOfTimes90DaysLate": "late_90", "NumberRealEstateLoansOrLines": "real_estate_loans",
    "NumberOfTime60-89DaysPastDueNotWorse": "late_60_89", "NumberOfDependents": "dependents",
}
CREDIT_FEATURES = ["utilization", "age", "late_30_59", "debt_ratio", "income", "open_lines",
                   "late_90", "real_estate_loans", "late_60_89", "dependents"]
CREDIT_LABELS = {
    "utilization": "Credit utilisation", "age": "Age", "late_30_59": "Times 30–59 days late",
    "debt_ratio": "Debt ratio", "income": "Monthly income", "open_lines": "Open credit lines",
    "late_90": "Times 90+ days late", "real_estate_loans": "Real-estate loans",
    "late_60_89": "Times 60–89 days late", "dependents": "Dependents",
}
CREDIT_TARGET = "SeriousDlqin2yrs"
DELINQ = ["late_30_59", "late_60_89", "late_90"]
# Features a lender could realistically ask an applicant to change (used by counterfactuals)
ACTIONABLE = ["utilization", "debt_ratio", "income", "open_lines"]


class CreditPreprocessor:
    """Cleaning + imputation. Every statistic is learned in fit() i.e. on the TRAINING fold only.
    - delinquency codes >= 20 (96/98 placeholders) -> NaN
    - utilisation clipped at 2.0; debt_ratio capped at the training 99th percentile
    - median imputation of income, dependents and delinquency counts
    """
    def __init__(self, util_cap: float = 2.0, debt_q: float = 0.99):
        self.util_cap, self.debt_q = util_cap, debt_q

    def _clean(self, X: pd.DataFrame) -> pd.DataFrame:
        X = X[CREDIT_FEATURES].astype("float64").copy()
        for c in DELINQ:
            X.loc[X[c] >= 20, c] = np.nan
        X["utilization"] = X["utilization"].clip(0, self.util_cap)
        X["debt_ratio"] = X["debt_ratio"].clip(0, self.debt_cap_)
        return X

    def fit(self, X: pd.DataFrame, y=None):
        self.debt_cap_ = float(X["debt_ratio"].quantile(self.debt_q))
        self.medians_ = self._clean(X).median().to_dict()
        return self

    def transform(self, X: pd.DataFrame) -> pd.DataFrame:
        return self._clean(X).fillna(self.medians_)

    def fit_transform(self, X, y=None):
        return self.fit(X, y).transform(X)
