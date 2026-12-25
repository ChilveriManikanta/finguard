import unittest

from backend.portable import run


class ModelEvidence(unittest.TestCase):
    def test_ledger_reconciliation_uses_cents(self):
        v=dict(type="CASH_OUT",amount=10.11,oldbalanceOrg=20.11,oldbalanceDest=1.05,
               newbalanceOrig=10,newbalanceDest=11.16,posting="custom",hour_of_day=13)
        a=run("fraud",v)
        self.assertEqual(a["review"]["flags"],[])
        self.assertEqual(a["review"]["observations"]["recipient_gap"],0)
        b=run("fraud",dict(v,newbalanceDest=11.15))
        self.assertEqual(b["review"]["flags"],["recipient_mismatch"])
        self.assertEqual(b["review"]["observations"]["recipient_gap"],-.01)
        self.assertTrue(b["review"]["required_review"])

    def test_inferred_balances_are_identified(self):
        v=dict(type="TRANSFER",amount=200,oldbalanceOrg=200,posting="sender_only")
        r=run("fraud",v)
        self.assertIn("derived_closing",r["review"]["flags"])
        self.assertIn("recipient_mismatch",r["review"]["flags"])
        self.assertIn("balance_emptied",r["review"]["flags"])
        self.assertIn("oldbalanceDest",r["review"]["assumed"])
        items={row["feature"]:row for row in r["explanation"]["items"]}
        self.assertTrue(items["newbalanceDest"]["assumed"])
        self.assertTrue(items["dest_balance_error"]["assumed"])

    def test_credit_consistency(self):
        r=run("credit",dict(income=4000,payments=4500,used_percent=102,open_lines=0,late_90=2))
        self.assertEqual(r["review"]["observations"]["late_count"],2)
        for name in ("payments_exceed_income","over_limit","accounts_inconsistent","usage_without_account","late_events"):
            self.assertIn(name,r["review"]["flags"])
        self.assertTrue(r["review"]["required_review"])

    def test_all_contributions_are_signed_and_ordered(self):
        for kind,values,n in (("credit",dict(income=5000,payments=950,used_percent=30),10),
                          ("fraud",dict(type="TRANSFER",amount=400,oldbalanceOrg=900,posting="posted"),12)):
            result=run(kind,values)
            x=result["explanation"]
            self.assertEqual(len(x["items"]),n)
            magnitudes=[abs(i["impact"]) for i in x["items"]]
            self.assertEqual(magnitudes,sorted(magnitudes,reverse=True))
            self.assertAlmostEqual(x["margin"],x["baseline"]+sum(i["impact"] for i in x["items"]),places=5)
            self.assertEqual(result["factors"],x["items"][:3])
            self.assertEqual(x["unit"],"raw_log_odds")
