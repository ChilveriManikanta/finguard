"""Launch the local FinGuard interface. Python 3.10+, no third-party modules."""
import argparse
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
import json
from pathlib import Path
import webbrowser

from backend.app.services.checks import CheckError
from backend.portable import model, run

WEB = Path(__file__).resolve().parent / "frontend/src/quick"
FILES = {"/":("index.html","text/html"),"/quick.css":("quick.css","text/css"),
         "/quick.js":("quick.js","text/javascript"),"/local.js":("local.js","text/javascript")}

class Handler(BaseHTTPRequestHandler):
    def send(self,status,body,kind="application/json"):
        data = body if isinstance(body,bytes) else json.dumps(body,allow_nan=False).encode()
        self.send_response(status)
        self.send_header("Content-Type",kind+"; charset=utf-8")
        self.send_header("Content-Length",str(len(data)))
        self.send_header("Cache-Control","no-store")
        self.send_header("X-Content-Type-Options","nosniff")
        self.send_header("Content-Security-Policy","default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
        self.end_headers()
        self.wfile.write(data)

    def permitted(self):
        origin = self.headers.get("Origin")
        host = self.headers.get("Host")
        return host in (f"127.0.0.1:{self.server.server_port}", f"localhost:{self.server.server_port}") and (
            not origin or origin=="http://"+host)

    def do_GET(self):
        if not self.permitted():
            return self.send(403,{"detail":"Local connections only."})
        path=self.path.split("?")[0]
        if path=="/health":
            return self.send(200,{"status":"ok","models":{"fraud":True,"credit":True}})
        if path not in FILES:
            return self.send(404,{"detail":"Not found."})
        file,mime=FILES[path]
        return self.send(200,(WEB/file).read_bytes(),mime)

    def do_POST(self):
        if not self.permitted():
            return self.send(403,{"detail":"Local connections only."})
        if self.path not in ("/quick/fraud","/quick/credit"):
            return self.send(404,{"detail":"Unknown check."})
        if self.headers.get_content_type()!="application/json":
            return self.send(415,{"detail":"Expected JSON."})
        try:
            length=int(self.headers.get('Content-Length','0'))
            if not 0<length<=16384:
                return self.send(413,{"detail":"Invalid request size."})
            data=json.loads(self.rfile.read(length))
            result=run(self.path.rsplit("/",1)[1],data)
        except CheckError as e:
            return self.send(422,{"detail":{"message":str(e),"field":e.field}})
        except (ValueError,OverflowError,RecursionError):
            return self.send(400,{"detail":"Invalid check data."})
        except Exception:
            return self.send(503,{"detail":"Scoring unavailable. Check the saved models."})
        return self.send(200,result)

    def log_message(self,*args):
        pass

def serve(port=0,open_browser=True):
    for k in ("fraud","credit"):
        model(k)
    with ThreadingHTTPServer(("127.0.0.1",port),Handler) as httpd:
        address=f"http://127.0.0.1:{httpd.server_port}/"
        print("FinGuard is ready. Open",address,flush=True)
        print("Leave this window open. Press Ctrl+C to stop.",flush=True)
        if open_browser:
            webbrowser.open(address)
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            pass

if __name__=="__main__":
    config=argparse.ArgumentParser(description=__doc__)
    config.add_argument("--port",type=int,default=0)
    config.add_argument("--no-browser",action="store_true")
    args=config.parse_args()
    serve(args.port,not args.no_browser)
