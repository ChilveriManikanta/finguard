import json
from pathlib import Path
from tempfile import TemporaryDirectory
from uuid import uuid4
import unittest
from fastapi.testclient import TestClient

from .store import Store
from .api import create_app

def case(kind="credit",**edits):
    values={"income":4200,"payments":2100,"used_percent":62} if kind=="credit" else {
        "type":"TRANSFER","amount":95064,"oldbalanceOrg":95064,"posting":"unchanged","hour_of_day":2}
    return {"reference":str(uuid4()),"kind":kind,"inputs":{**values,**edits}}


class ReviewService(unittest.TestCase):
    def setUp(self):
        self.folder=TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        self.path=Path(self.folder.name)/"test.sqlite3"
        self.db=Store(self.path)
        self.a=self.header("bank-a","intake","analyst")
        self.b=self.header("bank-b","intake","analyst")
        self.review=self.header("bank-a","control","reviewer")
        self.other=self.header("bank-b","control","reviewer")
        self.audit=self.header("bank-a","quality","auditor")
        self.c=TestClient(create_app(self.path))
        self.c.__enter__()
        self.addCleanup(self.c.__exit__,None,None,None)

    def header(self,org,actor,role):
        return {"Authorization":"Bearer "+self.db.issue(org,actor,role)}

    def post(self,data,h=None):
        return self.c.post("/v1/cases",json=data,headers=h or self.a)

    def test_console_and_metadata(self):
        for route in ("/","/app.css","/app.js","/checks","/health","/v1/openapi.json"):
            self.assertEqual(self.c.get(route).status_code,200)
        self.assertEqual(self.c.get("/v1/cases").status_code,401)
        meta=self.c.get("/v1/models",headers=self.audit)
        self.assertEqual(meta.headers["cache-control"],"no-store")
        self.assertEqual(len(meta.json()["credit"]["bundle_sha256"]),64)
        self.assertEqual(self.c.get("/v1/me",headers=self.review).json()["role"],"reviewer")

    def test_access_and_revocation(self):
        self.assertEqual(self.post(case(),self.review).status_code,403)
        self.assertEqual(self.post(case(),self.audit).status_code,403)
        self.db.revoke("bank-a","intake")
        self.assertEqual(self.post(case()).status_code,401)
        self.assertEqual(self.post(case(),self.b).status_code,200)

    def test_tenant_boundary(self):
        item=case()
        record=self.post(item).json()
        url="/v1/cases/"+record["id"]
        self.assertEqual(self.c.get(url,headers=self.b).status_code,404)
        self.assertEqual(self.c.post(url+"/review",headers=self.other,json={
            "state":"reviewed","version":1,"reason":"review_complete"}).status_code,404)
        for path in ("/v1/cases","/v1/summary"):
            self.assertEqual(self.c.get(path,headers=self.b).json()["total"],0)
        self.assertNotEqual(self.post(item,self.b).json()["id"],record["id"])
        self.assertEqual(self.c.get(url,headers=self.audit).status_code,200)

    def test_idempotent_submission(self):
        item=case("fraud")
        first=self.post(item).json()
        second=self.post(item).json()
        self.assertTrue(second["replayed"])
        self.assertEqual(first["id"],second["id"])
        item["inputs"]["amount"]=500
        self.assertEqual(self.post(item).status_code,409)
        self.assertEqual(self.c.get("/v1/summary",headers=self.a).json()["total"],1)

    def test_atomic_and_bounded_batch(self):
        old=case()
        self.post(old)
        old["inputs"]["income"]=5000
        def send(items):
            return self.c.post("/v1/batch",headers=self.a,json={"cases":items})
        self.assertEqual(send([case("fraud"),old]).status_code,409)
        self.assertEqual(send([case(),case("fraud",posting="custom")]).status_code,422)
        self.assertEqual(send([old,old]).status_code,422)
        self.assertEqual(send([case() for _ in range(11)]).status_code,422)
        self.assertEqual(self.c.get("/v1/summary",headers=self.a).json()["total"],1)
        self.assertEqual(len(send([case(),case("fraud")]).json()["items"]),2)
        self.assertEqual(self.c.get("/v1/cases?kind=credit&limit=1",headers=self.a).json()["total"],2)

    def test_redacted_reason_record(self):
        record=self.post(case()).json()
        report=record["report"]
        self.assertEqual(report["score"],575)
        self.assertTrue(report["human_review_required"])
        self.assertNotIn("decision",report)
        self.assertNotIn("inputs",record)
        xai=report["explanation"]
        self.assertTrue(all("value" not in i for i in xai["items"]))
        self.assertAlmostEqual(xai["margin"],xai["baseline"]+sum(i["impact"] for i in xai["items"]),places=5)
        self.assertIn("age",report["assumptions"])
        self.assertEqual(self.c.get("/v1/summary",headers=self.a).json()["with_assumptions"],1)
        self.assertNotIn(self.a["Authorization"].split()[1].encode(),self.path.read_bytes())

    def test_workflow(self):
        item=self.post(case("fraud")).json()
        path="/v1/cases/"+item["id"]
        def act(h,version=1,state="escalated",reason="specialist_review"):
            return self.c.post(path+"/review",headers=h,json=dict(version=version,state=state,reason=reason))
        for h in (self.a,self.audit):
            self.assertEqual(act(h).status_code,403)
        self.assertEqual(act(self.review,state="reviewed").status_code,409)
        self.assertEqual(act(self.review).json()["version"],2)
        self.assertEqual(act(self.review,1,"reviewed","review_complete").status_code,409)
        self.assertEqual(act(self.review,2,"reviewed","review_complete").status_code,200)
        self.assertEqual(act(self.review,3).status_code,409)
        result=self.c.get(path,headers=self.audit).json()
        self.assertEqual([i["action"] for i in result["events"]],["queued","escalated","reviewed"])
        self.assertIn("recipient_mismatch",result["report"]["flags"])

    def test_request_limits_and_privacy(self):
        invalid=self.post(case(email="sensitive-fixture"))
        self.assertEqual(invalid.status_code,422)
        self.assertNotIn("sensitive-fixture",invalid.text)
        self.assertEqual(self.post(case(income=True)).status_code,422)
        self.assertEqual(self.post(case(payments=-1)).status_code,422)
        self.assertEqual(self.c.post("/v1/cases",headers=self.a,content=b"x").status_code,415)
        self.assertEqual(self.post({"large":"x"*65537}).status_code,413)
        with TestClient(create_app(self.path,capacity=1)) as client:
            self.assertEqual(client.get("/v1/me",headers=self.a).status_code,200)
            self.assertEqual(client.get("/v1/me",headers=self.a).status_code,429)
            self.assertEqual(client.get("/v1/me",headers=self.b).status_code,200)


if __name__=="__main__":
    unittest.main()
