import { useEffect, useState } from "react";
import { init, logout, retryConnection, useApi } from "./lib/api";
import { Icon, Toaster } from "./components/ui";
import Quick from "./pages/Quick";
import Login from "./components/Login";
import Dashboard from "./pages/Dashboard";
import Fraud from "./pages/Fraud";
import Credit from "./pages/Credit";
import Explain from "./pages/Explain";
import History from "./pages/History";

const PAGES = [["dashboard", "Dashboard", "dash", Dashboard], ["fraud", "Fraud Detection", "fraud", Fraud], ["credit", "Credit Scoring", "credit", Credit],
  ["explain", "Explainability", "explain", Explain], ["history", "History", "history", History]];

function parseHash() {
  const [path, query = ""] = location.hash.replace(/^#\/?/, "").split("?"); const params = Object.fromEntries(new URLSearchParams(query));
  if (params.id) params.id = +params.id; return { page: PAGES.some((p) => p[0] === path) ? path : "fraud", params };
}
const nav = (page, params = {}) => { const q = new URLSearchParams(params).toString(); location.hash = `/${page}${q ? `?${q}` : ""}`; window.scrollTo(0, 0); };

export default function App() {
  const api = useApi();
  const [route, setRoute] = useState(parseHash);
  const [theme, setTheme] = useState(() => localStorage.getItem("fg_theme") || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
  useEffect(() => { init(); const h = () => setRoute(parseHash()); window.addEventListener("hashchange", h); return () => window.removeEventListener("hashchange", h); }, []);
  useEffect(() => { document.documentElement.dataset.theme = theme; localStorage.setItem("fg_theme", theme); }, [theme]);

  if (api.mode === "live" && api.needsLogin) return <Login />;
  const isCheck = ["fraud", "credit"].includes(route.page);
  if (isCheck && !route.params.advanced && api.mode !== "checking") {
    return <Quick nav={nav} kind={route.page} live={api.mode === "live"} />;
  }
  const Page = PAGES.find((p) => p[0] === route.page)[3];
  return (
    <div className="shell">
      <nav className="side" aria-label="Main">
        <div className="brand"><div className="brand-mark"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2"><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" /></svg></div><div><b>FinGuard</b><small>Explainable risk AI</small></div></div>
        {PAGES.map(([k, label, icon]) => <button key={k} className="nav" aria-current={route.page === k ? "page" : undefined} onClick={() => nav(k)}><Icon n={icon} />{label}</button>)}
        <div className="side-foot">Research workspace. All scores and decision labels are model estimates. No payment or loan is processed.</div>
      </nav>
      <div className="main">
        <header className="top">
          <button className="pill" onClick={retryConnection} title={api.mode === "live" ? "Connected to the FastAPI backend" : "Click to retry the connection"}>
            <i className={`dot ${api.mode === "live" ? "live" : "demo"}`} />{api.mode === "live" ? `Live API · ${api.health?.database ?? "db"}` : api.mode === "checking" ? "Connecting…" : "Demo mode · API offline"}</button>
          <div className="grow" />
          {api.user && <span className="muted">{api.user.full_name || api.user.username} · {api.user.role}</span>}
          <button className="btn sm" onClick={() => setTheme(theme === "dark" ? "light" : "dark")} aria-label="Toggle theme"><Icon n={theme === "dark" ? "sun" : "moon"} size={16} />{theme === "dark" ? "Light" : "Dark"}</button>
          {api.user && <button className="btn sm ghost" onClick={logout} aria-label="Sign out"><Icon n="logout" size={16} /></button>}
        </header>
        {api.mode === "demo" && <div className="banner err" role="status" style={{margin: 16}}>
          Demo dashboard. These historical records use simulated scores. Open Fraud Detection or Credit Scoring to run a trained model locally.
          <button className="btn sm" onClick={retryConnection} style={{marginLeft:12}}>Reconnect</button>
        </div>}
        {isCheck && api.mode === "live" && <button className="btn sm" style={{margin: "16px 24px 0"}} onClick={() => nav(route.page)}>← Simple check</button>}
        {api.mode === "checking" ? <div className="page"><div className="skeleton" style={{ height: 240 }} /></div> : <Page key={route.page + (route.params.id || "")} nav={nav} params={route.params} />}
      </div>
      <Toaster />
    </div>);
}
