"""Evidence for a human review. Rules do not alter model output."""
from decimal import Decimal


def review(kind, values, source):
    reasons=[]
    missing=[k for k,v in source.items() if v in ("assumed","training median")]
    calculated=[k for k,v in source.items() if v=="calculated"]
    if missing:
        reasons.append("missing_fields")
    if kind=="fraud":
        # Perform reconciliation in integer cents before feature rounding.
        def cents(key):
            return int(Decimal(str(values[key]))*100)
        a=cents("amount")
        sender=cents("oldbalanceOrg")-cents("newbalanceOrig")
        recipient=cents("newbalanceDest")-cents("oldbalanceDest")
        if calculated:
            reasons.append("derived_closing")
        if sender!=a:
            reasons.append("sender_mismatch")
        if recipient!=a:
            reasons.append("recipient_mismatch")
        if sender==recipient==0:
            reasons.append("no_movement")
        if a>cents("oldbalanceOrg"):
            reasons.append("above_start")
        if sender>0 and cents("newbalanceOrig")==0:
            reasons.append("balance_emptied")
        observations={"sender_debit":sender/100,"recipient_credit":recipient/100,
                      "sender_gap":(sender-a)/100,"recipient_gap":(recipient-a)/100}
    else:
        if values["utilization"]>1:
            reasons.append("over_limit")
        if values["debt_ratio"]>1:
            reasons.append("payments_exceed_income")
        if values["real_estate_loans"]>values["open_lines"]:
            reasons.append("accounts_inconsistent")
        if values["open_lines"]==0 and values["utilization"]>0:
            reasons.append("usage_without_account")
        late=sum(values[k] for k in ("late_30_59","late_60_89","late_90"))
        if late:
            reasons.append("late_events")
        observations={"late_count":late,"used_percent":round(values["utilization"]*100,6),
                      "debt_percent":round(values["debt_ratio"]*100,6)}
    return {"assumed":missing,"calculated":calculated,"flags":reasons,"observations":observations,
            "required_review":True,"purpose":"retrospective" if kind=="fraud" else "research"}
