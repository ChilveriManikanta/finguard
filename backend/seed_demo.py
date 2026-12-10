"""Optional: populate history with ~60 realistic predictions over the last 14 days.  python seed_demo.py"""
import asyncio, random, sys
from datetime import datetime, timedelta, timezone
sys.path.insert(0, ".")
import app  # noqa: sets sys.path
from sqlalchemy import select
from db.models import Explanation, Prediction, User
from db.session import SessionLocal, init_db
from app.services import scoring
from app.services.model_store import store

random.seed(3)

def fraud_case():
    t = random.choice(["TRANSFER", "CASH_OUT"]); amt = round(random.lognormvariate(8.5, 1.3), 2)
    old = round(amt * random.uniform(1.1, 40), 2)
    if random.random() < 0.18:    # drain pattern
        old = amt; new = 0.0; od = 0.0; nd = 0.0 if random.random() < .5 else round(amt, 2)
    else:
        new = round(old - amt, 2); od = round(random.uniform(0, 80000), 2); nd = round(od + amt, 2)
    return dict(type=t, amount=amt, oldbalanceOrg=old, newbalanceOrig=new, oldbalanceDest=od, newbalanceDest=nd, hour_of_day=random.randint(0, 23))

def credit_case():
    risky = random.random() < 0.3
    return dict(utilization=round(random.uniform(.6, 1.3) if risky else random.uniform(0, .5), 2), age=random.randint(21, 75),
                late_30_59=random.randint(0, 3) if risky else 0, debt_ratio=round(random.uniform(.4, 1.5) if risky else random.uniform(.05, .5), 2),
                income=random.randint(1800, 4000) if risky else random.randint(3500, 12000), open_lines=random.randint(3, 14),
                late_90=random.randint(0, 2) if risky else 0, real_estate_loans=random.randint(0, 3), late_60_89=random.randint(0, 2) if risky else 0,
                dependents=random.randint(0, 4))

async def main():
    await init_db(); store.load()
    async with SessionLocal() as s:
        user = (await s.execute(select(User).where(User.username == "analyst"))).scalar_one()
        for _ in range(60):
            kind = random.choice(["fraud", "credit"]); inp = fraud_case() if kind == "fraud" else credit_case()
            r = scoring.predict_fraud(inp) if kind == "fraud" else scoring.predict_credit(inp)
            ts = datetime.now(timezone.utc) - timedelta(days=random.random() * 13.5, hours=random.random() * 5)
            p = Prediction(kind=kind, user_id=user.id, inputs=inp, probability=r["probability"], raw_probability=r["raw_probability"],
                           decision=r["decision"], risk_level=r["risk_level"], score=r["score"], threshold=r["threshold"],
                           model_version=r["model_version"], created_at=ts)
            s.add(p); await s.flush()
            s.add(Explanation(prediction_id=p.id, method="shap", payload={"base_value": r["base_value"], "contributions": r["contributions"],
                  "narrative": r["narrative"], "reason_codes": r.get("reason_codes"), "features": r["features"], "thresholds": r["thresholds"]}))
        await s.commit()
    print("seeded 60 predictions")

asyncio.run(main())
