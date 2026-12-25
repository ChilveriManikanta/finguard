"""Check 120 generated cases across XGBoost, portable Python and embedded JS."""
import json
from pathlib import Path
import random
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from backend.portable import run
from backend.app.services import scoring
from backend.app.services.checks import normalize, summary
from backend.app.services.model_store import store


def generate():
    r = random.Random(21)
    for j in range(60):
        v = dict(income=r.randint(1,15000), payments=r.randint(0,3900), used_percent=r.randint(0,20000)/100)
        if j % 2:
            v.update(age=r.randint(19,80), open_lines=r.randint(1,29), late_90=r.randint(0,2),
                     late_30_59=r.randint(0,5), dependents=r.randint(0,6))
        yield "credit",v
        v = dict(type=r.choice(["TRANSFER","CASH_OUT"]), amount=r.randint(5,2000000)/100,
                 oldbalanceOrg=r.randint(2000000,3000000)/100,
                 posting=r.choice(["unchanged","posted","sender_only","custom"]))
        if j % 3:
            v.update(oldbalanceDest=r.randint(0,930000), hour_of_day=r.randrange(24))
        if v["posting"] == "custom":
            v.update(newbalanceOrig=0,newbalanceDest=r.randint(0,5000))
        yield "fraud",v


def verify():
    store.load()
    cases=[]
    max_p=max_shap=0
    for kind,values in generate():
        expected=run(kind,values)
        cases.append([kind,values,expected])
        inputs,sources=normalize(kind,values)
        predict=scoring.predict_credit if kind=="credit" else scoring.predict_fraud
        actual=summary(kind,inputs,sources,predict(inputs))
        for key in ("decision","score","review"):
            if expected[key]!=actual[key]:
                raise AssertionError((kind,len(cases),key))
        max_p=max(max_p,abs(expected["probability"]-actual["probability"]))
        scores={i["feature"]:i["impact"] for i in actual["explanation"]["items"]}
        max_shap=max(max_shap,max(abs(i["impact"]-scores[i["feature"]]) for i in expected["explanation"]["items"]))
    print(len(cases),"cases. Maximum probability difference",max_p,"maximum SHAP difference",max_shap)
    if max_p>1e-6 or max_shap>1e-4:
        raise AssertionError("Model replay exceeded tolerance")
    with tempfile.TemporaryDirectory() as directory:
        file=Path(directory)/"cases.json"
        file.write_text(json.dumps(cases),encoding="utf-8")
        subprocess.run(["node",str(ROOT/"tests/test_offline.mjs"),str(file)],cwd=ROOT,check=True)


if __name__=="__main__":
    verify()
