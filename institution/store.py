"""Single-site pilot storage. Scope every lookup to the authenticated institution."""
from contextlib import contextmanager
from datetime import datetime,timezone
import hashlib
import hmac
import json
import os
from pathlib import Path
import re
import secrets
import sqlite3
from uuid import uuid4

ROLES=("analyst","reviewer","auditor")
STATES=("queued","needs_evidence","escalated","reviewed")
REASONS={
    "needs_evidence":{"verify_records","missing_data","ledger_difference"},
    "escalated":{"model_limitation","unresolved_difference","specialist_review"},
    "reviewed":{"review_complete","outside_scope"},
}


def now():
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds")


class Conflict(Exception):
    pass


class Store:
    def __init__(self,db):
        self.path=Path(db)
        self.path.parent.mkdir(parents=True,exist_ok=True,mode=0o700)
        self.path.touch(mode=0o600,exist_ok=True)
        if os.name=="posix":
            os.chmod(self.path,0o600)
        with self.connection() as conn:
            conn.executescript("""
              CREATE TABLE IF NOT EXISTS credentials (
                digest TEXT PRIMARY KEY, org TEXT NOT NULL, actor TEXT NOT NULL, role TEXT NOT NULL,
                UNIQUE(org,actor));
              CREATE TABLE IF NOT EXISTS cases (
                org TEXT NOT NULL, id TEXT NOT NULL, ref TEXT NOT NULL, fingerprint TEXT NOT NULL,
                kind TEXT NOT NULL, creator TEXT NOT NULL, created TEXT NOT NULL, updated TEXT NOT NULL,
                state TEXT NOT NULL, version INTEGER NOT NULL, report TEXT NOT NULL,
                PRIMARY KEY(org,id), UNIQUE(org,ref));
              CREATE INDEX IF NOT EXISTS queue ON cases(org,state,updated);
              CREATE TABLE IF NOT EXISTS events (
                seq INTEGER PRIMARY KEY AUTOINCREMENT, org TEXT NOT NULL, id TEXT NOT NULL,
                ts TEXT NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL, reason TEXT NOT NULL);
              CREATE INDEX IF NOT EXISTS trail ON events(org,id,seq);
            """)

    @contextmanager
    def connection(self,write=False):
        conn=sqlite3.connect(self.path,timeout=5)
        conn.row_factory=sqlite3.Row
        try:
            with conn:
                if write:
                    conn.execute("BEGIN IMMEDIATE")
                yield conn
        finally:
            conn.close()

    def issue(self,org,actor,role):
        if role not in ROLES or not all(re.fullmatch(r"[a-zA-Z0-9_-]{2,48}",v) for v in (org,actor)):
            raise ValueError("Use a valid role and short, opaque institution and actor IDs.")
        token=secrets.token_urlsafe(32)
        digest=hashlib.sha256(token.encode()).hexdigest()
        with self.connection(True) as c:
            c.execute("INSERT INTO credentials VALUES (?,?,?,?)",(digest,org,actor,role))
        return token

    def revoke(self,org,actor):
        with self.connection(True) as c:
            return c.execute("DELETE FROM credentials WHERE org=? AND actor=?",(org,actor)).rowcount

    def identify(self,token):
        if not re.fullmatch(r"[A-Za-z0-9_-]{43}",token):
            return None
        digest=hashlib.sha256(token.encode()).hexdigest()
        with self.connection() as c:
            row=c.execute("SELECT org,actor,role FROM credentials WHERE digest=?",(digest,)).fetchone()
            return dict(row) if row else None

    @staticmethod
    def _view(row,full=True):
        out={k:row[k] for k in ("id","ref","kind","created","updated","state","version","creator")}
        report=json.loads(row["report"])
        out["report"]=report if full else {k:report[k] for k in ("band","probability","score","flags","assumptions")}
        return out

    def submit(self,user,batch):
        org,actor=user["org"],user["actor"]
        result=[]
        with self.connection(True) as c:
            for ref,fingerprint,kind,report in batch:
                row=c.execute("SELECT * FROM cases WHERE org=? AND ref=?",(org,ref)).fetchone()
                replay=row is not None
                if replay:
                    if not hmac.compare_digest(fingerprint,row["fingerprint"]):
                        raise Conflict("This reference already identifies different inputs.")
                else:
                    uid,ts=str(uuid4()),now()
                    c.execute("INSERT INTO cases VALUES (?,?,?,?,?,?,?,?,?,?,?)",
                              (org,uid,ref,fingerprint,kind,actor,ts,ts,"queued",1,json.dumps(report,allow_nan=False)))
                    c.execute("INSERT INTO events(org,id,ts,actor,action,reason) VALUES (?,?,?,?,?,?)",
                              (org,uid,ts,actor,"queued","submitted"))
                    row=c.execute("SELECT * FROM cases WHERE org=? AND id=?",(org,uid)).fetchone()
                result.append({**self._view(row),"replayed":replay})
        return result

    def list(self,user,state,kind,limit,offset):
        where="org=?"
        args=[user["org"]]
        if state:
            where+=" AND state=?"
            args.append(state)
        if kind:
            where+=" AND kind=?"
            args.append(kind)
        with self.connection() as c:
            c.execute("BEGIN")
            total=c.execute("SELECT count(*) FROM cases WHERE "+where,args).fetchone()[0]
            rows=c.execute("SELECT * FROM cases WHERE "+where+" ORDER BY updated DESC,id DESC LIMIT ? OFFSET ?",
                           [*args,limit,offset]).fetchall()
        return {"total":total,"items":[self._view(r,False) for r in rows]}

    def detail(self,user,uid):
        with self.connection() as c:
            c.execute("BEGIN")
            pair=(user["org"],uid)
            row=c.execute("SELECT * FROM cases WHERE org=? AND id=?",pair).fetchone()
            if not row:
                return None
            audit=c.execute("SELECT ts,actor,action,reason FROM events WHERE org=? AND id=? ORDER BY seq",pair).fetchall()
            return {**self._view(row),"events":[dict(r) for r in audit]}

    def update(self,user,uid,version,state,reason):
        pair=(user["org"],uid)
        with self.connection(True) as c:
            row=c.execute("SELECT * FROM cases WHERE org=? AND id=?",pair).fetchone()
            if not row:
                return None
            if row["creator"]==user["actor"]:
                raise PermissionError("A different reviewer must handle this case.")
            if row["version"]!=version:
                raise Conflict("This case changed. Refresh before reviewing.")
            if row["state"] in ("reviewed",state) or reason not in REASONS.get(state,set()):
                raise Conflict("Invalid transition or review reason.")
            ts=now()
            c.execute("UPDATE cases SET state=?,version=version+1,updated=? WHERE org=? AND id=?",
                      (state,ts,*pair))
            c.execute("INSERT INTO events(org,id,ts,actor,action,reason) VALUES (?,?,?,?,?,?)",
                      (user["org"],uid,ts,user["actor"],state,reason))
            updated=c.execute("SELECT * FROM cases WHERE org=? AND id=?",pair).fetchone()
            return self._view(updated)

    def stats(self,user):
        with self.connection() as c:
            rows=c.execute("""SELECT kind,state,count(*) n,
                              sum(CASE WHEN json_array_length(report,'$.assumptions')>0 THEN 1 ELSE 0 END) AS incomplete,
                              sum(CASE WHEN json_extract(report,'$.band')='higher' THEN 1 ELSE 0 END) AS higher
                              FROM cases WHERE org=? GROUP BY kind,state""",(user["org"],)).fetchall()
        return {"total":sum(row["n"] for row in rows),
                "by_state":{s:sum(r["n"] for r in rows if r["state"]==s) for s in STATES},
                "by_kind":{k:sum(r["n"] for r in rows if r["kind"]==k) for k in ("fraud","credit")},
                "with_assumptions":sum(r["incomplete"] for r in rows),
                "higher_band":sum(r["higher"] for r in rows)}
