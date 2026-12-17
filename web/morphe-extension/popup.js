const out = document.getElementById("out");
const local = document.getElementById("local");
const ago = (t) => (t ? Math.round((Date.now() - t) / 1000) + "s ago" : "never");
const line = (text, cls) => { const d = document.createElement("div"); d.textContent = text; if (cls) d.className = cls; return d; };
async function render() {
  const s = (await chrome.storage.session.get("status")).status || {};
  const c = await chrome.storage.local.get("local");
  local.checked = !!c.local;
  out.className = "";
  out.replaceChildren(
    line("Vault: " + (s.ok ? "connected" : s.error || "waiting for a Morphe tab"), s.ok ? "ok" : s.error ? "err" : "muted"),
    line(s.seen ? `Morphe tab: data seen ${ago(s.seen)} (${s.captured || 0} responses)` : "Morphe tab: nothing seen yet. Open or reload it.", s.seen ? "muted" : "err"),
    line(`last send ${ago(s.at)} · saved today ${s.stored || 0} · polling ${s.planSize || 0} views`, "muted"),
  );
}
local.addEventListener("change", () => chrome.storage.local.set({ local: local.checked }));
render();
setInterval(render, 2000);
