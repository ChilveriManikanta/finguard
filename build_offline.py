"""Build a single, offline HTML file from the local quick UI and numeric trees."""
import gzip
import json
from pathlib import Path
from backend.portable import model
from backend.app.services.checks import ROOT, CREDIT_LIMITS, DEFAULTS, LABELS, METRICS

WEB = ROOT / "frontend/src/quick"

def assets():
    bundle = {}
    for name in ("fraud", "credit"):
        model(name)  # Check digest and tree compatibility before publishing.
        with gzip.open(ROOT/"backend/portable"/(name+".json.gz"), "rt", encoding="utf-8") as src:
            bundle[name] = json.load(src)
    return dict(models=bundle, labels=LABELS, limits=CREDIT_LIMITS, defaults=DEFAULTS, cap=METRICS["debt_ratio_p99_cap"])

def render():
    def read(name):
        return (WEB/name).read_text(encoding="utf-8")
    data=json.dumps(assets(), separators=(",",":"), ensure_ascii=False, allow_nan=False).replace("<",r"\u003c")
    page=read("index.html").replace('<link rel="stylesheet" href="quick.css">','<style>'+read("quick.css")+'</style>')
    page=page.replace('<meta charset="utf-8">', '''<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'; connect-src 'none'">''')
    code=read("quick.js")+'\n'+read("offline.js")+'\nconst packed='+data+';\n'
    code+='mountChecks(document.getElementById("fg"),{score:offlineScorer(packed)});'
    assert '</script' not in code.lower()
    return page.replace('<script type="module" src="local.js"></script>','<script type="module">'+code+'</script>')

if __name__ == "__main__":
    out=ROOT/"FinGuard.html"
    out.write_text(render(),encoding="utf-8")
    (WEB/"models.json").write_text(json.dumps(assets(),separators=(",",":"),allow_nan=False),encoding="utf-8")
    print("Offline app ready at",out)
