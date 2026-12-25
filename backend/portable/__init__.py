"""Dependency-free evaluation of the exported numeric XGBoost trees.

The path-dependent Shapley contribution of a leaf is the integral of the
product of its other path probabilities times the change for that feature.
A depth-five tree needs at most a degree-four integrand. Three-point Gaussian
quadrature integrates this polynomial exactly. Repeated splits on a feature
are grouped before the integration.
"""
import gzip
import hashlib
import json
import math
import struct
from functools import lru_cache
from pathlib import Path
from backend.app.services.checks import ROOT, LABELS, normalize, summary

def f32(x):
    return struct.unpack('f', struct.pack('f',x))[0]

def features(kind, v):
    if kind=="credit":
        return {k:f32(x) for k,x in v.items()}
    data={k:f32(n) for k,n in v.items() if k!="type"}
    a=data["amount"]
    o,n,d,w=[data[k] for k in ("oldbalanceOrg","newbalanceOrig","oldbalanceDest","newbalanceDest")]
    data.update(type_transfer=float(v["type"]=="TRANSFER"),
        amount_to_balance_orig=min(1000.,f32(a/f32(o+1))),orig_balance_delta=f32(n-o),
        dest_balance_delta=f32(w-d),orig_balance_error=f32(f32(o-a)-n),dest_balance_error=f32(f32(d+a)-w))
    return data

@lru_cache(maxsize=2)
def model(kind):
    if kind not in ("fraud","credit"):
        raise ValueError("Unknown model")
    path=Path(__file__).parent / (kind+".json.gz")
    with gzip.open(path,"rt",encoding="utf8") as f:
        m=json.load(f)
    bundle=ROOT/"ml/artifacts"/kind/"bundle.joblib"
    if hashlib.sha256(bundle.read_bytes()).hexdigest()!=m["origin"]:
        raise RuntimeError("The saved models changed. Re-export the trees or run the full API.")
    def leaves(tree, i=0, path=None):
        left,right,key,cut,weight=tree[i]
        path=path or {}
        if left<0:
            if len(path)>5:
                raise ValueError("Unsupported tree depth")
            if cut:
                yield (cut,tuple((k,*arr) for k,arr in path.items()))
            return
        miss,low,high=path.get(key,(1.,-math.inf,math.inf))
        for child,lo,hi in ((left,low,min(high,cut)),(right,max(low,cut),high)):
            frac=tree[child][4]/weight
            yield from leaves(tree,child,{**path,key:(miss*frac,lo,hi)})
    m["paths"]=[leaf for tree in m["trees"] for leaf in leaves(tree)]
    return m

SHIFT=math.sqrt(.6)/2
QUAD=((.5-SHIFT,5/18),(.5,8/18),(.5+SHIFT,5/18))

def explain(m,x):
    phi=[0.]*len(x)
    base=m["base"]
    for leaf,path in m["paths"]:
        base+=leaf*math.prod(item[1] for item in path)
        changes=[(k,q,int(lo<=x[k]<hi)-q) for k,q,lo,hi in path]
        for z,weight in QUAD:
            factors=[q+z*d for k,q,d in changes]
            val=leaf*weight*math.prod(factors)
            if val:
                for (k,q,d),factor in zip(changes,factors):
                    phi[k]+=d*val/factor
    return phi,base

def evaluate(m,x):
    margin=m["base"]
    for tree in m["trees"]:
        j=0
        while True:
            left,right,key,cut,_=tree[j]
            if left<0:
                margin=f32(margin+cut)
                break
            j=left if x[key]<cut else right
    raw=f32(1/f32(1+f32(math.exp(-margin))))
    bounded=min(1.-1e-6,max(1e-6,raw))
    slope,intercept=m["calibration"]
    probability=1/(1+math.exp(-slope*math.log(bounded/(1-bounded))-intercept))
    return probability,margin,raw

def run(kind,data):
    inputs,source=normalize(kind,data)
    m=model(kind)
    values=features(kind,inputs)
    x=[values[name] for name in m["names"]]
    p,margin,_=evaluate(m,x)
    phi,base=explain(m,x)
    if abs(base+sum(phi)-margin)>.001:
        raise ValueError("The explanation does not match the model.")
    items=sorted([dict(feature=k,label=LABELS[k],value=v,shap=part)
                    for k,v,part in zip(m["names"],x,phi)],key=lambda r:-abs(r["shap"]))
    t=m["thresholds"]
    score=None
    if kind=="fraud":
        decision,risk=(("BLOCK","High") if p>=t["block"] else
                       ("REVIEW","Medium") if p>=t["review"] else ("ALLOW","Low"))
    else:
        decision="DECLINE" if p>=t["decline"] else "REFER" if p>=t["approve"] else "APPROVE"
        risk="Low" if p<.05 else "Moderate" if p<.12 else "High" if p<.25 else "Very high"
        safe=max(.0001,min(.9999,p))
        score=round(min(850,max(300,600+20*math.log2((1-safe)/(safe*50)))))
    result=dict(probability=p,decision=decision,risk_level=risk,score=score,
                thresholds=t,base_value=base,contributions=items,model_version=m["version"])
    return summary(kind,inputs,source,result)
