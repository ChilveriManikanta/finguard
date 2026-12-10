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
        print("all API checks passed")

if __name__ == "__main__":
    run()

def test_api():
    run()
