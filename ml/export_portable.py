"""Export a pair of locally trained FinGuard XGBoost models for Python and HTML.

Run only on trusted, locally trained joblib bundles. Loading joblib executes code.
Requires the project's full ML dependencies. No training or network calls.
"""
import gzip
import hashlib
import json
from pathlib import Path
import joblib
import numpy as np
from scipy.special import logit
from .common import ARTIFACTS
from .features import CREDIT_FEATURES, FRAUD_FEATURES


def export(kind):
    file = ARTIFACTS / kind / "bundle.joblib"
    trained = joblib.load(file)
    learner = json.loads(trained["model"].get_booster().save_raw(raw_format="json"))["learner"]
    base = json.loads(learner["learner_model_param"]["base_score"])
    if isinstance(base, list):
        if len(base) != 1:
            raise ValueError("Only binary classifiers are supported")
        base = base[0]
    cal = trained["calibrator"].lr_
    if learner["objective"]["name"] != "binary:logistic" or learner["gradient_booster"]["name"] != "gbtree":
        raise ValueError("Expected the binary logistic XGBoost tree model")
    if list(trained["features"]) != (CREDIT_FEATURES if kind=="credit" else FRAUD_FEATURES):
        raise ValueError("Review portable preprocessing before changing the feature list")
    record = dict(names=list(trained["features"]),version=trained["version"],origin=hashlib.sha256(file.read_bytes()).hexdigest(),
                  thresholds={k:float(t) for k,t in trained["thresholds"].items()},
                  calibration=[float(cal.coef_[0,0]),float(cal.intercept_[0])],
                  base=float(logit(np.float32(base))),trees=[])
    if kind=="fraud":
        record["thresholds"]["review"]=min(record["thresholds"]["block"]*.5,record["thresholds"]["review"])
    for tree in learner["gradient_booster"]["model"]["trees"]:
        if any(tree["split_type"]):
            raise ValueError("Categorical splits are unsupported")
        columns=[tree[k] for k in ("left_children","right_children","split_indices","split_conditions","sum_hessian")]
        nodes=[[a,b,k,float(np.float32(c)),float(np.float32(w))] for a,b,k,c,w in zip(*columns,strict=True)]
        def depth(idx):
            a,b=nodes[idx][:2]
            return 0 if a<0 else 1+max(depth(a),depth(b))
        if depth(0)>5:
            raise ValueError("This export supports trees up to depth five")
        record["trees"].append(nodes)
    return gzip.compress(json.dumps(record,separators=(",",":"),allow_nan=False).encode(),mtime=0)


if __name__=="__main__":
    folder=Path(__file__).resolve().parents[1]/"backend/portable"
    exports={name:export(name) for name in ("fraud","credit")}
    for name,blob in exports.items():
        out=folder/(name+".json.gz")
        temp=out.with_suffix(".tmp")
        temp.write_bytes(blob)
        temp.replace(out)
        print("Exported",out)
    print("Check the optional field defaults in quick.js against metrics.json, then run python build_offline.py.")
