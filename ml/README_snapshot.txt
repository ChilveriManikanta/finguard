From repo root, after retraining, regenerate the offline demo snapshot:
python - <<'PY'
import json; from pathlib import Path
A=Path("ml/artifacts"); s={}
for t in ("fraud","credit"):
    f=A/t/"fairness.json"
    s[t]={"metrics":json.loads((A/t/"metrics.json").read_text()),"xai_eval":json.loads((A/t/"xai_eval.json").read_text()),"fairness":json.loads(f.read_text()) if f.exists() else None}
Path("frontend/src/lib/snapshot.json").write_text(json.dumps(s,separators=(",",":")))
PY
