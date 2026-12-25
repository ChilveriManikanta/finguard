import {mountChecks} from "./quick.js";
async function score(kind, values) {
  const response = await fetch("/quick/" + kind, {
    method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(values),
    signal:AbortSignal.timeout(15000)
  }).catch(() => {throw new Error("Cannot reach FinGuard. Restart the local app and try again.")});
  const data = await response.json();
  if(!response.ok) {
    const error = new Error(data.detail?.message || data.detail || "Check failed.");
    error.field=data.detail?.field;
    throw error;
  }
  return data;
}
mountChecks(document.getElementById("fg"),{score});
