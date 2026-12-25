"""Run from the project root with python -m unittest discover -s tests."""
from http.client import HTTPConnection
import json
import threading
import unittest

from backend.app.services.checks import CheckError, normalize, DEFAULTS, CREDIT_LIMITS
from backend.portable import run, model, explain, evaluate, features
from start import Handler, ThreadingHTTPServer

FRAUD=dict(type="TRANSFER",amount=95064,oldbalanceOrg=95064,posting="unchanged",hour_of_day=2)
CREDIT=dict(income=4200,payments=2100,used_percent=62)

class CompactChecks(unittest.TestCase):
    def test_recorded_outcomes(self):
        for posting, expected in (("posted",(20,11.15)),("unchanged",(30.1,1.05)),("sender_only",(20,1.05))):
            x,src=normalize("fraud",dict(type="CASH_OUT",amount=10.1,oldbalanceOrg=30.1,
                                        oldbalanceDest=1.05,posting=posting))
            self.assertEqual((x["newbalanceOrig"],x["newbalanceDest"]),expected)
            self.assertEqual(x["hour_of_day"],12)
            self.assertEqual(src["newbalanceDest"],"calculated")

    def test_custom_balances(self):
        v=dict(FRAUD,posting="custom",newbalanceOrig=95064,newbalanceDest=0)
        actual=run("fraud",v)
        self.assertEqual(run("fraud",FRAUD)["probability"],actual["probability"])
        after=next(i for i in actual["inputs"] if i["key"]=="newbalanceDest")
        self.assertEqual(after["source"],"entered")

    def test_credit_derivation(self):
        x,src=normalize("credit",CREDIT)
        self.assertEqual(x["debt_ratio"],.5)
        self.assertEqual(x["utilization"],.62)
        for key in CREDIT_LIMITS:
            self.assertEqual(x[key],DEFAULTS[key])
            self.assertEqual(src[key],"training median")
        self.assertEqual(normalize("credit",{**CREDIT,"real_estate_loans":0})[0]["real_estate_loans"],0)

    def test_invalid_credit(self):
        for k,v in (("income",0),("income",False),("income",1.111),("payments",-1),("late_90",2.5),
                ("used_percent",201),("age",18),("open_lines",-5),("late_30_59",98),
                ("income",float("inf")),("income",float("nan")),("used_percent","80"),("other",7)):
            with self.subTest(k=k,value=v), self.assertRaises(CheckError):
                normalize("credit",{**CREDIT,k:v})

    def test_invalid_fraud(self):
        for change in [dict(type="OTHER"),dict(hour_of_day=24),dict(oldbalanceDest=-.01),dict(amount=0),
                    dict(posting="maybe"),dict(posting="custom"),dict(posting="posted",amount=95065),
                    dict(newbalanceOrig=2),dict(oldbalanceOrg=None)]:
            with self.subTest(change=change), self.assertRaises(CheckError):
                normalize("fraud",{**FRAUD,**change})

    def test_trained_examples(self):
        f=run("fraud",FRAUD)
        self.assertEqual(f["decision"],"REVIEW")
        self.assertAlmostEqual(f["probability"],.61082401,places=6)
        self.assertEqual(f["factors"][0]["feature"],"newbalanceDest")
        self.assertTrue(f["factors"][0]["assumed"])
        c=run("credit",CREDIT)
        self.assertEqual(c["score"],575)
        self.assertTrue(any(item["assumed"] for item in c["factors"]))
        profile=dict(CREDIT,age=38,open_lines=7,dependents=2,real_estate_loans=1,
                     late_30_59=1,late_60_89=0,late_90=0)
        c=run("credit",profile)
        self.assertEqual(c["score"],542)
        self.assertAlmostEqual(c["probability"],.128349672,places=6)
        self.assertEqual(c["factors"][0]["direction"],"up")

    def test_contributions_sum_to_margin(self):
        for task,case in (("fraud",FRAUD),("credit",CREDIT)):
            m=model(task)
            row=features(task,normalize(task,case)[0])
            x=[row[n] for n in m["names"]]
            phi,base=explain(m,x)
            self.assertAlmostEqual(sum(phi)+base,evaluate(m,x)[1],places=4)

class LocalServer(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.s=ThreadingHTTPServer(("127.0.0.1",0),Handler)
        cls.t=threading.Thread(target=cls.s.serve_forever,daemon=True)
        cls.t.start()

    @classmethod
    def tearDownClass(cls):
        cls.s.shutdown()
        cls.t.join()
        cls.s.server_close()

    def request(self,path,body=None,**extra):
        conn=HTTPConnection("127.0.0.1",self.s.server_port,timeout=10)
        try:
            conn.request("POST" if body is not None else "GET",path,
                         body=json.dumps(body) if body is not None else None,
                         headers={"Content-Type":"application/json",**extra})
            response=conn.getresponse()
            return response.status,response.read()
        finally:
            conn.close()

    def test_frontend(self):
        for p in ("/","/quick.js","/quick.css","/local.js","/health"):
            status,data=self.request(p)
            self.assertEqual(status,200)
            self.assertTrue(data)
        self.assertEqual(self.request("/ml/artifacts/credit/bundle.joblib")[0],404)

    def test_local_scoring(self):
        for k,v in (("credit",CREDIT),("fraud",FRAUD)):
            status,payload=self.request("/quick/"+k,v)
            self.assertEqual(status,200)
            self.assertEqual(json.loads(payload),run(k,v))

    def test_server_validation(self):
        status,payload=self.request("/quick/credit",dict(CREDIT,income=0))
        self.assertEqual(status,422)
        self.assertEqual(json.loads(payload)["detail"]["field"],"income")
        self.assertEqual(self.request("/quick/credit",CREDIT,Origin="https://other.invalid")[0],403)
        self.assertEqual(self.request("/quick/credit",CREDIT,**{"Content-Type":"text/plain"})[0],415)
        self.assertEqual(self.request("/quick/credit",dict(CREDIT,save=True))[0],422)
        self.assertEqual(self.request("/quick/other",{})[0],404)

if __name__ == "__main__":
    unittest.main()
