"""Local-only institution pilot. Create credentials outside the repository."""
import argparse
import os
from pathlib import Path
import sqlite3
from tempfile import TemporaryDirectory
from .store import Store,ROLES


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db",type=Path,default=Path.home()/".finguard-pilot"/"cases.sqlite3")
    commands=parser.add_subparsers(dest="command",required=True)
    for cmd in ("serve","demo"):
        p=commands.add_parser(cmd)
        p.add_argument("--port",type=int,default=8090)
    for cmd in ("issue","revoke"):
        p=commands.add_parser(cmd)
        p.add_argument("org")
        p.add_argument("actor")
        if cmd=="issue":
            p.add_argument("role",choices=ROLES)
    args=parser.parse_args()
    if os.name=="posix":
        os.umask(0o077)
    if args.command=="issue":
        try:
            print(Store(args.db).issue(args.org,args.actor,args.role),flush=True)
        except sqlite3.IntegrityError:
            parser.error("Actor already exists. Use a new ID or explicitly revoke the prior key.")
        except ValueError as exc:
            parser.error(str(exc))
        return
    if args.command=="revoke":
        print("Revoked" if Store(args.db).revoke(args.org,args.actor) else "Actor not found")
        return
    from .api import create_app
    import uvicorn
    def serve(db):
        print(f"Open http://127.0.0.1:{args.port}/ in a browser. Use Ctrl+C to stop.",flush=True)
        uvicorn.run(create_app(db),host="127.0.0.1",port=args.port,access_log=False,proxy_headers=False)
    if args.command=="demo":
        with TemporaryDirectory(prefix="fg-demo-") as tmp:
            path=Path(tmp)/"demo.sqlite3"
            s=Store(path)
            print("Temporary local demo. Use fictional data only. Keys and cases expire when this server stops.")
            for role in ROLES:
                print(role.ljust(10),s.issue("sample-bank","demo-"+role,role),flush=True)
            serve(path)
    else:
        serve(args.db)


if __name__=="__main__":
    main()
