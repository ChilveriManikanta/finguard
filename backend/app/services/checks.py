"""Input contract shared by the authenticated API and single-user local app."""
from __future__ import annotations

import math
from .review import review
from decimal import Decimal
from pathlib import Path
import json

ROOT = Path(__file__).resolve().parents[3]
METRICS = json.loads((ROOT / "ml/artifacts/credit/metrics.json").read_text(encoding="utf8"))["split"]
DEFAULTS = METRICS["imputation_medians"]
MAX_MONEY = 1_000_000_000_000
LABELS = {
    "amount": "Amount", "oldbalanceOrg": "Sender balance before", "oldbalanceDest": "Recipient balance before",
    "newbalanceOrig": "Sender balance after", "newbalanceDest": "Recipient balance after",
    "hour_of_day": "Transaction hour", "income": "Monthly income", "payments": "Monthly debt payments",
    "used_percent": "Credit limit used", "open_lines": "Open credit accounts", "late_30_59": "30–59 days late",
    "late_60_89": "60–89 days late", "late_90": "90+ days late", "real_estate_loans": "Property loans",
    "age": "Age", "dependents": "Dependents", "utilization": "Credit limit used", "debt_ratio": "Debt payments / income",
    "type_transfer": "Transaction type", "type": "Transaction type", "amount_to_balance_orig": "Amount / starting balance",
    "orig_balance_delta": "Change in sender balance", "dest_balance_delta": "Change in recipient balance",
    "orig_balance_error": "Sender balance difference", "dest_balance_error": "Recipient balance difference",
}
CREDIT_LIMITS = {"age": (19,110), "open_lines": (0,80), "late_30_59": (0,19), "late_60_89": (0,19),
                 "late_90": (0,19), "real_estate_loans": (0,60), "dependents": (0,20)}

class CheckError(ValueError):
    def __init__(self, field, message):
        self.field = field
        super().__init__(message)

def number(data, key, low=0, high=MAX_MONEY, integer=False, default=None, money=False):
    val = data.get(key)
    title = LABELS[key]
    if val is None and default is not None:
        val = default
    if type(val) not in (int,float) or abs(val)>MAX_MONEY or not math.isfinite(val):
        raise CheckError(key, f"Enter a valid number for {title.lower()}.")
    if integer and not float(val).is_integer():
        raise CheckError(key, f"{title} must be a whole number.")
    if not low <= val <= high:
        raise CheckError(key, f"{title} must be between {low:,} and {high:,}.")
    if money and Decimal(str(val)) % Decimal("0.01"):
        raise CheckError(key, f"{title} can have up to two decimal places.")
    return int(val) if integer else float(val)

def normalize(kind, data):
    """Return explicit model input values and their provenance. Never infer posting status."""
    if not isinstance(data,dict):
        raise CheckError("", "Send one set of details.")
    if kind == "fraud":
        allowed = {"amount","type","oldbalanceOrg","oldbalanceDest","newbalanceOrig","newbalanceDest",
                   "posting","hour_of_day"}
    elif kind == "credit":
        allowed = {"income","payments","used_percent",*CREDIT_LIMITS}
    else:
        raise CheckError("", "Choose fraud or credit.")
    if set(data)-allowed:
        raise CheckError("", "Unrecognized input. Check the field names.")
    source = {}
    if kind == "fraud":
        if data.get("type") not in ("TRANSFER","CASH_OUT"):
            raise CheckError("type","Choose transfer or cash withdrawal.")
        posting = data.get("posting")
        if posting not in ("posted","unchanged","sender_only","custom"):
            raise CheckError("posting","Choose how the balances changed after the transaction.")
        a = number(data,"amount",0.01,money=True)
        before = number(data,"oldbalanceOrg",money=True)
        dest = number(data,"oldbalanceDest",default=0,money=True)
        hour = number(data,"hour_of_day",0,23,True,12)
        if posting=="custom":
            after=number(data,"newbalanceOrig",money=True)
            received=number(data,"newbalanceDest",money=True)
        else:
            if any(data.get(k) is not None for k in ("newbalanceOrig","newbalanceDest")):
                raise CheckError("posting","Choose actual balances to enter closing balances.")
            if a>before and posting!="unchanged":
                raise CheckError("amount","This exceeds the starting balance. Check the amount or enter actual closing balances.")
            after=before if posting=="unchanged" else round(before-a,2)
            received=round(dest+a,2) if posting=="posted" else dest
            if received>MAX_MONEY:
                raise CheckError("oldbalanceDest","The recipient’s balance would exceed the supported maximum.")
            source.update(newbalanceOrig="calculated",newbalanceDest="calculated")
        if data.get("oldbalanceDest") is None:
            source["oldbalanceDest"]="assumed"
        if data.get("hour_of_day") is None:
            source["hour_of_day"]="assumed"
        inputs=dict(type=data["type"],amount=a,oldbalanceOrg=before,newbalanceOrig=after,
                    oldbalanceDest=dest,newbalanceDest=received,hour_of_day=hour)
    else:
        income=number(data,"income",0.01,money=True)
        pay=number(data,"payments",money=True)
        used=number(data,"used_percent",0,200)
        debt=pay/income
        if debt>METRICS["debt_ratio_p99_cap"]:
            raise CheckError("payments","Payments exceed the model’s supported ratio. Check the amounts and units.")
        inputs=dict(income=income,debt_ratio=debt,utilization=used/100)
        source.update(debt_ratio="calculated",utilization="converted")
        for k,(lo,hi) in CREDIT_LIMITS.items():
            inputs[k]=number(data,k,lo,hi,True,DEFAULTS[k])
            if data.get(k) is None:
                source[k]="training median"
    return inputs,source

def summary(kind, inputs, source, result):
    """Keep the explanation separate from risk probabilities and real-world decisions."""
    assumed={k for k,v in source.items() if v in ("assumed","training median")}
    dependencies={"dest_balance_delta":["oldbalanceDest","newbalanceDest"],
                  "dest_balance_error":["oldbalanceDest","newbalanceDest","amount"],
                  "orig_balance_delta":["oldbalanceOrg","newbalanceOrig"],
                  "orig_balance_error":["oldbalanceOrg","newbalanceOrig","amount"],
                  "amount_to_balance_orig":["oldbalanceOrg","amount"]}
    if source.get("newbalanceDest")=="calculated" and "oldbalanceDest" in assumed:
        assumed.add("newbalanceDest")
    reasons=[]
    for row in result["contributions"]:
        k=row["feature"]
        reasons.append({"name":LABELS.get(k,row["label"]), "feature":k, "value":row["value"],
                    "direction":"up" if row["shap"]>0 else "down" if row["shap"]<0 else "neutral",
                    "impact":round(float(row["shap"]),7),
                    "assumed": k in assumed or bool(assumed.intersection(dependencies.get(k,[])))})
    top=[item for item in reasons if item["impact"]][:3]
    base=float(result["base_value"])
    margin=base+sum(float(r["shap"]) for r in result["contributions"])
    if not math.isfinite(margin):
        raise ValueError("Invalid model margin")
    explanation={"baseline":round(base,7),"margin":round(margin,7),
                 "method":"TreeSHAP","unit":"raw_log_odds","items":reasons}
    return {"kind":kind,"probability":result["probability"],"score":result.get("score"),
            "risk_level":result["risk_level"],"decision":result["decision"],"thresholds":result["thresholds"],
            "model_version":result["model_version"],"factors":top,
            "explanation":explanation, "review":review(kind,inputs,source),
            "inputs":[{"key":k,"label":LABELS[k],"value":v,"source":source.get(k,"entered")} for k,v in inputs.items()]}
