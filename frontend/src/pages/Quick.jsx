import {useEffect, useRef} from "react";
import {logout, quickScore, retryConnection} from "../lib/api";
import {mountChecks} from "../quick/quick.js";
import styles from "../quick/quick.css?inline";

import {offlineScorer} from "../quick/offline.js";

let local;
async function localScore(kind, values) {
  if (!local) {
    const data = await import("../quick/models.json");
    local = offlineScorer(data.default);
  }
  return local(kind, values);
}

// The same form and result renderer is served by start.py without a build.
export default function Quick({kind, nav, live}) {
  const host = useRef(null);
  useEffect(() => {
    const shadow = host.current.shadowRoot || host.current.attachShadow({mode: "open"});
    const style = document.createElement("style");
    style.textContent = styles;
    const root = document.createElement("main");
    root.id = "fg";
    shadow.replaceChildren(style, root);
    document.title = "Risk checks · FinGuard";
    const dispose = mountChecks(root, {score: live ? quickScore : localScore, embedded: live, kind, nav, logout, retry: live ? undefined : retryConnection});
    return () => { dispose(); shadow.replaceChildren(); };
  }, [kind, nav, live]);
  return <div ref={host} />;
}
