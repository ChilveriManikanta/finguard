"""Plain-English narratives and adverse-action reason codes built from SHAP contributions."""
from __future__ import annotations

def money(v: float) -> str:
    return f"{v:,.0f}"

def _fraud_phrase(f: str, v: float, up: bool, label: str = "") -> str:
    if f == "orig_balance_error":
        return "the sender's balance does not reconcile with the amount moved" if up else "the sender's ledger reconciles with the amount moved"
    if f == "dest_balance_error":
        return "the recipient's balance did not increase by the amount received" if up else "the recipient's balance changed consistently with the amount"
    if f == "amount_to_balance_orig":
        return f"the amount equals {v:.0%} of the sender's balance" if up else f"the amount is only {v:.0%} of the sender's balance"
    if f == "newbalanceOrig":
        return "the sender is left with almost nothing" if up and v < 1 else f"the sender keeps a balance of {money(v)}"
    if f == "oldbalanceOrg":
        return f"the sender's pre-transaction balance ({money(v)}) fits the pattern of drained accounts" if up else f"the sender's balance of {money(v)} looks normal"
    if f == "amount":
        return f"the amount ({money(v)}) is unusually large" if up else f"the amount ({money(v)}) is ordinary"
    if f == "type_transfer":
        return "TRANSFER transactions carry more fraud risk" if v >= 0.5 else "CASH_OUT is the other fraud-prone type, but this one is less typical"
    if f == "hour_of_day":
        return f"{int(v):02d}:00 is a higher-risk hour" if up else f"{int(v):02d}:00 is a typical hour"
    if f == "newbalanceDest":
        return f"the recipient's balance after the transfer ({money(v)}) matches the pattern of mule accounts" if up else "the recipient's resulting balance looks normal"
    if f == "oldbalanceDest":
        return "the recipient account was empty beforehand" if up and v < 1 else f"the recipient's prior balance ({money(v)}) looks normal"
    return f"{label.lower()} ({v:,.2f}) " + ("pushes toward fraud" if up else "is reassuring")

def fraud_narrative(decision: str, prob: float, contribs: list[dict]) -> str:
    ups = [c for c in contribs if c["shap"] > 0][:3]
    downs = [c for c in contribs if c["shap"] < 0][:1]
    head = {"BLOCK": "This transaction is blocked", "REVIEW": "This transaction needs manual review", "ALLOW": "This transaction is allowed"}[decision]
    s = f"{head}: the model estimates a {prob:.1%} chance of fraud. "
    if ups:
        s += "The strongest risk signals are " + "; ".join(_fraud_phrase(c["feature"], c["value"], True, c["label"]) for c in ups) + ". "
    if downs:
        s += "Offsetting this, " + _fraud_phrase(downs[0]["feature"], downs[0]["value"], False, downs[0]["label"]) + "."
    elif not ups:
        s += "No feature pushed the score meaningfully upward."
    return s.strip()

CREDIT_REASON = {
    "utilization": "Revolving credit utilisation is high relative to limits",
    "debt_ratio": "Monthly debt payments are high relative to income",
    "late_30_59": "Recent payments were 30–59 days late",
    "late_60_89": "Recent payments were 60–89 days late",
    "late_90": "History of payments 90+ days late",
    "age": "Age/credit-history profile is associated with higher risk in the training data",
    "income": "Monthly income is low relative to obligations",
    "open_lines": "Number of open credit lines",
    "real_estate_loans": "Number of real-estate loans",
    "dependents": "Number of dependents",
}

def reason_codes(contribs: list[dict], n: int = 4) -> list[dict]:
    return [{"rank": i + 1, "feature": c["feature"], "label": c["label"], "text": CREDIT_REASON.get(c["feature"], c["label"]),
             "impact": c["shap"]} for i, c in enumerate([c for c in contribs if c["shap"] > 0][:n])]

def credit_narrative(decision: str, pd_: float, score: int, tier: str, contribs: list[dict]) -> str:
    ups = [c for c in contribs if c["shap"] > 0][:3]
    downs = [c for c in contribs if c["shap"] < 0][:2]
    s = f"Estimated probability of serious delinquency within two years is {pd_:.1%} (credit score {score}, {tier.lower()} risk) → {decision}. "
    if ups:
        s += "Main factors increasing risk: " + ", ".join(f"{c['label'].lower()} ({_fmt(c)})" for c in ups) + ". "
    if downs:
        s += "Factors helping the applicant: " + ", ".join(f"{c['label'].lower()} ({_fmt(c)})" for c in downs) + "."
    return s.strip()

def _fmt(c: dict) -> str:
    v = c["value"]
    return f"{v:.0%}" if c["feature"] == "utilization" else (f"{v:.2f}" if c["feature"] == "debt_ratio" else f"{v:,.0f}")
