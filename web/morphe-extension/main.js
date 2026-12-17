// Page world (runs before Morphe's own code). Read-only: it copies what the page RECEIVES and polls GET urls the
// page itself has used (the plan comes from the local server). It never sends writes and never changes the page.
(() => {
  if (window.__morpheLogger) return;
  window.__morpheLogger = true;
  const ORIGIN = location.origin;
  const queue = [];
  const MAX_BODY = 4 * 1024 * 1024;
  const push = (r) => { r.t = Date.now(); queue.push(r); };
  const toExt = (msg) => window.postMessage({ __ml: "to_ext", msg }, "*");
  const isV1 = (u) => { try { const x = new URL(u, ORIGIN); return x.origin === ORIGIN && x.pathname.startsWith("/v1/"); } catch (e) { return false; } };

  // ---- passive: fetch ----
  const origFetch = window.fetch.bind(window);
  window.fetch = async function (input, init) {
    const res = await origFetch(input, init);
    try {
      const url = typeof input === "string" ? input : (input && input.url) || String(input);
      const method = ((init && init.method) || (input && input.method) || "GET").toUpperCase();
      if (isV1(url) && method === "GET") {
        res.clone().text().then((body) => {
          if (body.length <= MAX_BODY) push({ kind: "http", url: new URL(url, ORIGIN).href, method, status: res.status, body });
        }).catch(() => {});
      }
    } catch (e) {}
    return res;
  };

  // ---- passive: XHR ----
  const XO = XMLHttpRequest.prototype.open, XS = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (m, u) { this.__ml = { m: String(m).toUpperCase(), u }; return XO.apply(this, arguments); };
  XMLHttpRequest.prototype.send = function () {
    if (this.__ml && this.__ml.m === "GET" && isV1(this.__ml.u)) {
      this.addEventListener("load", () => {
        try {
          const rt = this.responseType;
        const body = rt === "" || rt === "text" ? this.responseText : rt === "json" ? JSON.stringify(this.response) : null;
        if (body == null) return; // blob / arraybuffer / document responses aren't logged
          push({ kind: "http", url: new URL(this.__ml.u, ORIGIN).href, method: "GET", status: this.status, body });
        } catch (e) {}
      });
    }
    return XS.apply(this, arguments);
  };

  // ---- passive: WebSocket + EventSource (the live wire) ----
  const b64 = (buf) => { let s = ""; const a = new Uint8Array(buf); for (let i = 0; i < a.length; i++) s += String.fromCharCode(a[i]); return "b64:" + btoa(s); };
  const OWS = window.WebSocket;
  window.WebSocket = new Proxy(OWS, {
    construct(T, args) {
      const ws = new T(...args);
      const url = String(args[0]);
      if (url.includes("/v1/community")) return ws;  // other people's messages: not logged
      ws.addEventListener("message", (ev) => {
        const d = ev.data;
        if (typeof d === "string") push({ kind: "ws", url, body: d });
        else if (d instanceof ArrayBuffer) push({ kind: "ws", url, body: b64(d) });
        else if (d instanceof Blob) d.arrayBuffer().then((b) => push({ kind: "ws", url, body: b64(b) }));
      });
      return ws;
    },
  });
  const OES = window.EventSource;
  if (OES) {
    window.EventSource = new Proxy(OES, {
      construct(T, args) {
        const es = new T(...args);
        const url = new URL(String(args[0]), ORIGIN).href;
        es.addEventListener("message", (ev) => push({ kind: "sse", url, body: String(ev.data) }));
        return es;
      },
    });
  }

  // ---- hand what was captured to the extension (driven by the clock at the bottom) ----
  const sendQueue = () => { if (queue.length) toExt({ type: "recs", recs: queue.splice(0, queue.length) }); };

  // ---- active poller (only in the elected tab) ----
  let plan = [], leader = false;
  const due = {}, since = {};
  window.addEventListener("message", (e) => {
    if (e.source !== window || !e.data || e.data.__ml !== "from_ext") return;
    const m = e.data.msg;
    if (m.type === "hello_reply") { leader = !!m.leader; plan = m.plan || []; }
  });
  let lastHello = 0;
  const hello = () => { lastHello = Date.now(); toExt({ type: "hello" }); };
  hello();

  async function pollOnce() {
    if (!leader || !plan.length) return;
    const now = Date.now();
    for (const p of plan) {
      if ((due[p.key] || 0) > now) continue;
      due[p.key] = now + p.every * 1000 + Math.floor(Math.random() * 500);
      let url = p.url;
      if (p.since && since[p.key]) { const u = new URL(url); u.searchParams.set("since", since[p.key]); url = u.href; }
      try {
        const r = await origFetch(url, { credentials: "include" });
        const body = await r.text();
        if (p.since) { try { const j = JSON.parse(body); if (j.ts) since[p.key] = j.ts; } catch (e) {} }
        if (body.length <= MAX_BODY) push({ kind: "poll", url, method: "GET", status: r.status, body });
        if (r.status === 401 || r.status === 403) { due[p.key] = now + 120000; }
      } catch (e) { due[p.key] = now + 60000; }
    }
  }
  // One clock for everything: send captured data, say hello (keeps the leader choice and the vault's
  // "logging" status fresh), and poll. Timers in a hidden tab get throttled to once a minute; a Worker's
  // timer is not, so use it as the clock when the page allows it.
  let ticking = false;
  const tick = async () => {
    sendQueue();
    if (Date.now() - lastHello >= 60000) hello();
    if (ticking) return;
    ticking = true;
    try { await pollOnce(); } finally { ticking = false; }
  };
  try {
    const w = new Worker(URL.createObjectURL(new Blob(["setInterval(()=>postMessage(0),1000)"], { type: "text/javascript" })));
    w.onmessage = tick;
  } catch (e) {
    setInterval(tick, 1000);
  }
})();
