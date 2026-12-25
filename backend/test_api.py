"""Smoke test: python -m pytest backend/test_api.py  (or just: python backend/test_api.py)"""
import os, sys, tempfile
os.environ["DATABASE_URL"] = f"sqlite+aiosqlite:///{tempfile.mkdtemp()}/t.db"
sys.path.insert(0, os.path.dirname(__file__))
from fastapi.testclient import TestClient
from app.main import app

def run():
    with TestClient(app) as c:
        assert c.get("/health").json()["models"] == {"fraud": True, "credit": True}
        assert c.post("/predict/fraud", json={}).status_code == 401
        tok = c.post("/auth/login", json={"username": "analyst", "password": "analyst123"}).json()["access_token"]
        h = {"Authorization": f"Bearer {tok}"}
        brief = dict(type="TRANSFER",amount=95064,oldbalanceOrg=95064,posting="unchanged",hour_of_day=2)
        assert c.post("/quick/fraud", json=brief).status_code == 401
        preview = c.post("/quick/fraud",headers=h,json=brief).json()
        assert preview["decision"] == "REVIEW" and "id" not in preview, preview
        assert len(preview["factors"]) == 3
        assert c.post("/quick/fraud",headers=h,json={**brief,"posting":"custom"}).status_code == 422
        assert c.post("/quick/credit",headers=h,json={"income":0,"payments":2200,"used_percent":32}).status_code==422
        assert c.get("/history",headers=h).json()["total"] == 0
        f = c.post("/predict/fraud", headers=h, json=dict(type="TRANSFER", amount=181, oldbalanceOrg=181, newbalanceOrig=0, oldbalanceDest=0, newbalanceDest=0, hour_of_day=3)).json()
        assert f["decision"] == "BLOCK" and f["id"], f
        cr = c.post("/predict/credit", headers=h, json=dict(utilization=0.6, age=38, late_30_59=1, debt_ratio=0.5, income=4200, open_lines=7, late_90=0, real_estate_loans=1, late_60_89=0, dependents=2)).json()
        assert cr["counterfactuals"] and cr["score"]
        e = c.post("/explanation", headers=h, json={"prediction_id": cr["id"]}).json()
        assert e["agreement"] and e["contributions"][0]["lime"] is not None
        assert c.post("/explanation", headers=h, json={"prediction_id": cr["id"]}).json()["cached"]
        assert c.get("/history", headers=h, params={"kind": "credit"}).json()["total"] == 1
        assert "id,created_at" in c.get("/history/export.csv", headers=h).text
        st = c.get("/history/stats", headers=h).json(); assert st["total"] == 2
        assert c.get(f"/history/{f['id']}", headers=h).json()["audit"]
        assert c.get("/models/credit", headers=h).json()["fairness"]
        assert c.get("/explanation/global/fraud", headers=h).json()["global_importance"]
        compact = dict(income=4200, payments=2100, used_percent=62)
        check = c.post("/quick/credit",headers=h,json={**compact,"save":True}).json()
        assert check["score"] == 575 and check["id"], check
        saved = c.get(f"/history/{check['id']}",headers=h).json()
        assert saved["inputs"]["utilization"]==.62
        assert saved["explanations"]["shap"]["input_sources"]["age"] == "training median"
        assert c.get("/history/stats",headers=h).json()["total"] == 3
        print("all API checks passed")

if __name__ == "__main__":
    run()

def test_api():
    run()
