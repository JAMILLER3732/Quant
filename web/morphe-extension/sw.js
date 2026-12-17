// Service worker: turns what the Morphe tab receives into log lines and sends them to the Research Vault.
// This is the logic server.py used to run on the PC (change detection, live-wire throttling, the poll plan),
// moved here because the vault runs on serverless functions that keep no memory between requests.
// config.json (written when the vault builds this download) holds the vault address and the owner's API key.

const MORPHE = "https://morphe.daeltaframework.com";
const LOCAL = "http://127.0.0.1:8765";

// Never poll these (writes, auth, other people's content, heavy jobs). Passive capture skips them too.
const DENY = ["/v1/auth", "/v1/community", "/v1/forum", "/v1/users", "/v1/me", "/v1/scripts", "/v1/sources",
  "/v1/research", "/v1/backtest", "/v1/studio", "/v1/data/", "/v1/signals/save", "/v1/signals/delete",
  "/v1/signals/eval", "/v1/signals/test", "/v1/signals/stream", "/v1/portfolio/save", "/v1/portfolio/delete",
  "/v1/portfolio/rename", "/v1/portfolio/preview", "/v1/journal/save", "/v1/journal/delete"];
// poll cadence (seconds) by path prefix; first match wins; default 300
const CADENCE = [["/v1/orderflow/live", 3], ["/v1/tape", 30], ["/v1/brief", 60], ["/v1/dealer", 60], ["/v1/inst", 60],
  ["/v1/orderflow", 300], ["/v1/signals", 120], ["/v1/portfolio", 120], ["/v1/lab/study", 900],
  ["/v1/lab/catalog", 3600], ["/v1/journal", 600]];
const VOLATILE = new Set(["asof", "cached_until", "age_s", "rest_age_s", "ts", "built", "budget", "seconds", "now", "server_time"]);
// The live wire sends the engine's full state about once a second. Each top-level key is logged to wire_<key>
// when it changes, at most once per WIRE_EVERY seconds (default 1 s).
const WIRE_EVERY = { heat: 60, quant: 15, profile: 15, models: 5, peer: 5, spark: 5, drivers: 5, corr: 5, tda: 5, dealer: 5 };
const WIRE_SKIP = new Set(["type", "ts"]);

const SEND_EVERY_MS = 5000;
const MAX_REQ_BYTES = 3.5 * 1024 * 1024; // compressed; the vault accepts up to 4.5 MB per request
const MAX_PENDING = 20000;               // lines kept while the vault is unreachable

let cfg = null;
const hashes = new Map(), wireLast = new Map();
let templates = null, studyIds = null;
let captured = 0;
let pending = [], sending = false, lastSend = 0, flushTimer = null, stats = null;

async function config() {
  if (cfg) return cfg;
  try { cfg = await (await fetch(chrome.runtime.getURL("config.json"))).json(); } catch (e) { cfg = {}; }
  return cfg;
}
async function loadState() {
  if (templates) return;
  const s = await chrome.storage.local.get(["templates", "studyIds"]);
  templates = s.templates || {};
  studyIds = s.studyIds || [];
}
async function setStatus(patch) {
  const cur = (await chrome.storage.session.get("status")).status || {};
  await chrome.storage.session.set({ status: { ...cur, ...patch } });
}

const denied = (path) => DENY.some((d) => path.startsWith(d));
const isoT = (ms) => new Date(ms || Date.now()).toISOString().replace("Z", "+00:00");

function keyOf(url) {
  const u = new URL(url);
  const q = [...u.searchParams].filter(([k, v]) => v !== "" && !["since", "until", "_", "t"].includes(k))
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));
  return u.pathname + (q.length ? "?" + q.map(([k, v]) => `${k}=${v}`).join("&") : "");
}
const fname = (path) => (path.replace("/v1/", "").replace(/^\/+|\/+$/g, "") || "root").replace(/\//g, "_").toLowerCase().replace(/[^a-z0-9_]/g, "_");

function canon(v) {
  if (Array.isArray(v)) return "[" + v.map(canon).join(",") + "]";
  if (v && typeof v === "object") return "{" + Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + canon(v[k])).join(",") + "}";
  return JSON.stringify(v);
}
async function sha1(s) {
  const d = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function digest(body) {
  try {
    let j = JSON.parse(body);
    if (j && typeof j === "object" && !Array.isArray(j)) j = Object.fromEntries(Object.entries(j).filter(([k]) => !VOLATILE.has(k)));
    return sha1(canon(j));
  } catch (e) { return sha1(body); }
}

function emit(stream, t, obj, extra = {}) {
  pending.push({ stream, t, line: JSON.stringify(obj), ...extra });
  if (pending.length > MAX_PENDING) pending.splice(0, pending.length - MAX_PENDING);
}

async function wire(t, url, body) {
  let j;
  try { j = JSON.parse(body); } catch (e) { emit("wire_raw", t, { t, url, msg: body.slice(0, 20000) }); return; }
  if (!j || typeof j !== "object" || Array.isArray(j) || j.type !== "update") { emit("wire_other", t, { t, url, msg: j }); return; }
  const now = Date.now() / 1000;
  for (const [k, v] of Object.entries(j)) {
    if (WIRE_SKIP.has(k)) continue;
    if (now - (wireLast.get(k) || 0) < (WIRE_EVERY[k] || 1)) continue;
    const h = await sha1(canon(v));
    if (hashes.get("wire:" + k) === h) continue;
    hashes.set("wire:" + k, h);
    wireLast.set(k, now);
    const name = ("wire_" + k).toLowerCase().replace(/[^a-z0-9_]/g, "_").slice(0, 80);
    emit(name, t, { t, ts: j.ts ?? null, v });
  }
}

function noteCatalog(body) {
  const ids = [];
  const walk = (o) => {
    if (Array.isArray(o)) o.forEach(walk);
    else if (o && typeof o === "object") {
      if (typeof o.id === "string" && o.id.includes(".") && "lab" in o) ids.push(o.id);
      Object.values(o).forEach(walk);
    }
  };
  walk(body);
  if (ids.length) { studyIds = [...new Set(ids)].sort(); chrome.storage.local.set({ studyIds }); }
}

async function ingest(recs) {
  await loadState();
  captured += recs.length;
  setStatus({ seen: Date.now(), captured });
  for (const r of recs) {
    const url = r.url || "";
    let path;
    try { path = new URL(url).pathname; } catch (e) { continue; }
    const t = isoT(r.t);
    if (r.kind === "ws" || r.kind === "sse") { await wire(t, url, r.body || ""); continue; }
    if (!path.startsWith("/v1/") || denied(path)) continue;
    const k = keyOf(url);
    if (r.kind === "http" && (r.method || "GET") === "GET" && r.status === 200 && templates[k] !== url) {
      templates[k] = url;
      chrome.storage.local.set({ templates });
    }
    const body = r.body || "";
    const h = await digest(body);
    if (hashes.get(k) === h) continue;
    hashes.set(k, h);
    let parsed;
    try { parsed = JSON.parse(body); } catch (e) { parsed = { _raw: body.slice(0, 4000) }; }
    if (path === "/v1/lab/catalog" && parsed && typeof parsed === "object") noteCatalog(parsed);
    const src = r.kind === "poll" ? "poll" : "page";
    emit(fname(path).slice(0, 80), t, { t, src, url_key: k, status: r.status, body: parsed }, { url_key: k, src, status: r.status });
  }
}

function plan() {
  const out = [];
  const learned = new Set(Object.values(templates).map((u) => { const x = new URL(u); return x.pathname + "|" + (x.searchParams.get("id") || ""); }));
  const variant = (base, over) => { const u = new URL(base); for (const [k, v] of Object.entries(over)) u.searchParams.set(k, v); return u.href; };
  // extra Classic-chart settings (same endpoint the Classic table uses), from the learned 15m template
  const base = Object.entries(templates).find(([k]) => k.startsWith("/v1/wave") && k.includes("tf=15m"));
  if (base) for (const [tf, deg, days] of [["1m", 10, 3], ["5m", 20, 10], ["5m", 10, 10], ["30m", 7, 365]]) {
    const url = variant(base[1], { tf, degree: String(deg), days: String(days) });
    out.push({ key: keyOf(url), url, every: 120, since: false });
  }
  // Vector tab: the purple line from each model, intraday + daily
  const vbase = Object.entries(templates).find(([k]) => k.startsWith("/v1/vector"));
  if (vbase) for (const model of ["vwap", "svm", "candle"]) for (const [tf, deg, bars] of [["15m", 10, 500], ["5m", 20, 500], ["1d", 1, 160]]) {
    const url = variant(vbase[1], { model, tf, degree: String(deg), bars: String(bars) });
    out.push({ key: keyOf(url), url, every: tf !== "1d" ? 120 : 600, since: false });
  }
  for (const sid of studyIds) { // every study in the catalog, default inputs, unless the UI already showed its inputs
    if (learned.has("/v1/lab/study|" + sid)) continue;
    out.push({ key: `/v1/lab/study?id=${sid}&product=NQ`, every: sid.startsWith("sw_") ? 3600 : 900,
      url: `${MORPHE}/v1/lab/study?id=${encodeURIComponent(sid)}&product=NQ`, since: false });
  }
  for (const [k, url] of Object.entries(templates)) {
    const path = new URL(url).pathname;
    if (denied(path)) continue;
    const every = (CADENCE.find(([pre]) => path.startsWith(pre)) || [0, 300])[1];
    out.push({ key: k, url, every, since: path.endsWith("/orderflow/live") });
  }
  return out;
}

async function gzip(text) {
  const s = new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

async function postBatch(c, recs) {
  const bodyText = JSON.stringify({ recs, info: { agent: "morphe-extension/2.0.0", pending: pending.length } });
  const body = await gzip(bodyText);
  if (body.length > MAX_REQ_BYTES && recs.length > 1) {
    const mid = Math.ceil(recs.length / 2);
    const a = await postBatch(c, recs.slice(0, mid));
    if (!a.ok) return { ...a, rest: [...(a.rest || []), ...recs.slice(mid)] };
    return postBatch(c, recs.slice(mid));
  }
  if (body.length > MAX_REQ_BYTES) return { ok: true, stored: 0 }; // one snapshot too big to send: drop it
  const headers = { Authorization: "Bearer " + c.key, "Content-Type": "application/octet-stream", "X-Body-Encoding": "gzip" };
  // Vercel preview addresses sit behind Vercel's login. The bypass secret (when the project has one) gets past it;
  // otherwise sending this browser's Vercel login cookie does, if you're signed in to Vercel in Chrome.
  if (c.bypass) headers["x-vercel-protection-bypass"] = c.bypass;
  const res = await fetch(c.vault + "/api/vault/morphe/ingest", { method: "POST", headers, body, credentials: "include" });
  const isJson = (res.headers.get("content-type") || "").includes("application/json");
  const j = isJson ? await res.json().catch(() => ({})) : {};
  if (res.ok && isJson) return { ok: true, stored: j.stored || 0 };
  // Not the vault answering (Vercel's login page, or a redirect to it): keep the data and say what's wrong.
  if (!isJson) return { ok: false, status: res.status, blocked: true, error: "Vercel is blocking the extension before it reaches the vault (deployment protection). See the Morphe log page for the fix.", rest: recs };
  // 507 = vault storage cap reached, 401/403 = this copy's key was replaced: retrying can't help, so drop it
  return { ok: false, status: res.status, error: j.reason || j.error || "HTTP " + res.status, rest: [401, 403, 507].includes(res.status) ? [] : recs };
}

// Send what's waiting at most every SEND_EVERY_MS. A call that comes too early leaves a timer, so the
// last lines before the tab goes quiet still go out instead of waiting for the next message.
function later(ms) {
  if (!flushTimer) flushTimer = setTimeout(() => { flushTimer = null; flush(true); }, Math.max(0, ms));
}

async function flush(force) {
  const c = await config();
  if (!c.vault || !c.key) return;
  if (sending) { if (pending.length) later(SEND_EVERY_MS); return; }
  const wait = SEND_EVERY_MS - (Date.now() - lastSend);
  if (!force && wait > 0) { later(wait); return; }
  sending = true; lastSend = Date.now();
  const recs = pending; pending = [];
  try {
    const r = await postBatch(c, recs);
    const day = new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
    // kept in session storage so "saved today" survives Chrome restarting this service worker
    if (!stats) stats = (await chrome.storage.session.get("stats")).stats || { stored: 0, day };
    if (stats.day !== day) stats = { stored: 0, day };
    if (r.ok) stats.stored += r.stored;
    await chrome.storage.session.set({ stats });
    if (r.ok) { await setStatus({ ok: true, error: null, at: Date.now(), stored: stats.stored }); }
    else {
      if (r.rest && r.rest.length) pending = [...r.rest, ...pending].slice(-MAX_PENDING);
      await setStatus({ ok: false, error: !r.blocked && (r.status === 401 || r.status === 403) ? "the vault refused the key: download the extension again from the Morphe page" : r.error, at: Date.now() });
    }
  } catch (e) {
    pending = [...recs, ...pending].slice(-MAX_PENDING);
    await setStatus({ ok: false, error: "can't reach the vault (" + String(e.message || e).slice(0, 80) + ")", at: Date.now() });
  } finally {
    sending = false;
    if (pending.length) later(SEND_EVERY_MS);
  }
}

async function postLocal(recs) {
  const { local } = await chrome.storage.local.get("local");
  if (!local) return;
  try { await fetch(LOCAL + "/ingest", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ recs }) }); } catch (e) {}
}

async function isLeader(tabId) {
  const { leader } = await chrome.storage.session.get("leader");
  if (leader === tabId) return true;
  if (leader != null) {
    try { await chrome.tabs.get(leader); return false; } catch (e) { /* old leader tab is gone */ }
  }
  await chrome.storage.session.set({ leader: tabId });
  return true;
}

chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (m.type === "recs") {
    postLocal(m.recs);
    ingest(m.recs).then(() => flush(false));
    return false;
  }
  if (m.type === "hello") {
    (async () => {
      const c = await config();
      const lead = await isLeader(sender.tab && sender.tab.id);
      let p = [];
      if (lead && c.vault && c.key) { await loadState(); p = plan(); }
      await setStatus({ planSize: p.length });
      flush(true); // also a heartbeat: the vault page shows the tab is open
      reply({ leader: lead, plan: p });
    })();
    return true;
  }
});
