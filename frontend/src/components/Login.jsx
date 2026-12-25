import { useState } from "react";
import { login } from "../lib/api";

export default function Login() {
  const [u, setU] = useState("analyst"), [p, setP] = useState(import.meta.env.DEV ? "analyst123" : ""), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  async function go(e) { e.preventDefault(); setBusy(true); setErr(""); try { await login(u, p); } catch (x) { setErr(x.message); } finally { setBusy(false); } }
  return (
    <div className="login"><form className="card card-b stack" onSubmit={go}>
      <div className="brand" style={{ padding: 0 }}><div className="brand-mark"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2"><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" /></svg></div><div><b>FinGuard</b><small>Sign in to continue</small></div></div>
      <div className="field"><label htmlFor="u">Username</label><input id="u" value={u} onChange={(e) => setU(e.target.value)} autoComplete="username" /></div>
      <div className="field"><label htmlFor="p">Password</label><input id="p" type="password" value={p} onChange={(e) => setP(e.target.value)} autoComplete="current-password" /></div>
      {err && <div className="banner err" role="alert">{err}</div>}
      <button className="btn primary" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
      {import.meta.env.DEV && <p className="faint" style={{ fontSize: 12.5 }}>Local demo account · analyst / analyst123</p>}
    </form></div>);
}
