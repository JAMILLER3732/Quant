// London Strategic Edge (LSE Data 3.0) as a price source for the Terminal
// (server only). The key is read from the encrypted DATA store and sent only
// in the X-API-Key header to download.londonstrategicedge.com, never in a URL.
// Docs: https://github.com/londonstrategicedge/lse-data/blob/main/docs/api.md
//
// Limits on the free plan that shape this code: 60 calls a minute, one
// download (export) open at a time per key, 2.5M rows an export. So exports
// go through one queue, a 429 is waited out once (Retry-After up to 8 s), and
// callers cache what comes back.

import { HttpError, credentials } from "./feeds";
import { parseLseCsv, parseTime, ymd } from "./lseparse";

export const LSE_BASE = "https://download.londonstrategicedge.com";

// Futures roots the desk uses, and words that find them by name in the
// `futures` market when the root itself isn't the listed symbol.
export const LSE_FUTURES: Record<string, string[]> = {
  NQ: ["nasdaq"], ES: ["s&p 500", "s&p"], YM: ["dow"], RTY: ["russell"],
  CL: ["crude"], GC: ["gold"], ZN: ["10-year", "10 year", "note"], "6E": ["euro"],
};

export type LseCred = { key: string; config: Record<string, string> };
export async function lseCred(): Promise<LseCred | null> {
  return credentials("lse");
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let chain: Promise<unknown> = Promise.resolve();
/** Run one export at a time (the key allows one open download). */
function queued<T>(f: () => Promise<T>): Promise<T> {
  const next = chain.then(f, f);
  chain = next.catch(() => undefined);
  return next;
}

async function call(key: string, path: string, params: Record<string, string>, text = false): Promise<unknown> {
  const url = `${LSE_BASE}${path}?${new URLSearchParams(params)}`;
  for (let attempt = 0; ; attempt++) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 25_000);
    try {
      const r = await fetch(url, { headers: { "X-API-Key": key, Accept: "application/json, text/csv, */*", "User-Agent": "research-vault-terminal" }, signal: ctrl.signal, redirect: "error", cache: "no-store" });
      if (r.status === 429 && attempt === 0) {
        const wait = Number(r.headers.get("retry-after") ?? "5");
        if (wait <= 8) { await sleep(Math.max(1, wait) * 1000); continue; }
      }
      if (!r.ok) {
        let msg = `HTTP ${r.status}`;
        try { const j = await r.json(); if (j?.message) msg = String(j.message); } catch { /* not JSON */ }
        throw new HttpError(r.status, msg);
      }
      return text ? await r.text() : await r.json();
    } catch (e) {
      if (e instanceof Error && e.name === "AbortError") throw new Error("LSE timed out after 25 s.");
      throw e;
    } finally {
      clearTimeout(t);
    }
  }
}

/** Plan and limits for the key: the DATA test. */
export async function lseUsage(key: string) {
  const u = (await call(key, "/v3/usage", {})) as { key?: string; plan?: string; markets?: string[]; calls_per_minute?: number; withheld?: string | null };
  if (u.withheld) throw new Error(u.withheld);
  return { plan: u.plan ?? "?", markets: u.markets ?? [], calls_per_minute: u.calls_per_minute ?? null, name: u.key ?? "" };
}

type Pair = { symbol: string; name?: string; pair_id?: number; active?: boolean };
const RESOLVED = new Map<string, { at: number; v: { market: string; symbol: string } }>();

/** Which LSE market and symbol a desk symbol (NQ, ES, QQQ, AAPL…) reads from. */
export async function lseResolve(cred: LseCred, sym: string): Promise<{ market: string; symbol: string }> {
  const s = sym.toUpperCase();
  const override = cred.config[`sym_${s.toLowerCase()}`]?.trim();
  const ck = `${s}:${override ?? ""}`;
  const hit = RESOLVED.get(ck);
  if (hit && Date.now() - hit.at < 12 * 3600_000) return hit.v;
  let v: { market: string; symbol: string };
  if (LSE_FUTURES[s]) {
    if (override) v = { market: "futures", symbol: override };
    else {
      const exact = (await call(cred.key, "/v3/pairs", { market: "futures", symbol: s, limit: "5" })) as { pairs?: Pair[] };
      let pick = exact.pairs?.[0];
      if (!pick) {
        const found: Pair[] = [];
        for (const q of [s, ...LSE_FUTURES[s]]) {
          const r = (await call(cred.key, "/v3/pairs", { market: "futures", q, limit: "50", sort: "popular" })) as { pairs?: Pair[] };
          found.push(...(r.pairs ?? []));
          if (found.length) break;
        }
        const words = LSE_FUTURES[s];
        const score = (p: Pair) => (p.symbol.toUpperCase().startsWith(s) ? 0 : 2) + (words.some((w) => (p.name ?? "").toLowerCase().includes(w)) ? 0 : 1) + (p.active === false ? 3 : 0);
        pick = found.sort((a, b) => score(a) - score(b) || a.symbol.length - b.symbol.length)[0];
      }
      if (!pick) throw new Error(`LSE lists no futures contract for ${s}. Set its symbol in DATA.`);
      v = { market: "futures", symbol: pick.symbol };
    }
  } else {
    v = { market: cred.config.stocks_market || "us_stocks", symbol: override || s };
  }
  RESOLVED.set(ck, { at: Date.now(), v });
  return v;
}

const TF: Record<string, string> = { "1m": "1m", "5m": "5m", "15m": "15m", "30m": "30m", "60m": "1h", "1d": "1d" };
const RANGE_DAYS: Record<string, number> = { "1d": 1, "5d": 5, "7d": 7, "1mo": 31, "3mo": 92, "6mo": 183, "1y": 366, "2y": 731, "5y": 1827, "10y": 3653, "60d": 60, "730d": 730 };

/** OHLCV bars from LSE for a desk symbol, interval and Yahoo-style range. */
export async function lseBars(cred: LseCred, sym: string, interval: string, range: string) {
  const tf = TF[interval];
  if (!tf) throw new Error("Interval not served by LSE.");
  const { market, symbol } = await lseResolve(cred, sym);
  const days = RANGE_DAYS[range] ?? 60;
  // Dates select trading days, both ends included; reach back a little further
  // so weekends and holidays don't leave a short range empty.
  const from = ymd(Date.now() - Math.ceil(days * 1.45 + 4) * 864e5);
  const to = ymd(Date.now() + 864e5);
  const csv = (await queued(() => call(cred.key, "/v3/export", { market, symbol, timeframe: tf, data: "candles", from, to, format: "csv", adjusted: "1" }, true))) as string;
  const bars = parseLseCsv(csv);
  if (!bars.length) throw new Error(`LSE has no ${interval} bars for ${symbol}.`);
  const last = bars[bars.length - 1];
  // Previous session close: the last bar of the day before the latest bar's day (UTC 22:00 roll ~ futures session).
  const sess = (t: number) => ymd(t + 2 * 3600_000);
  const lastDay = sess(last.t);
  let prev = NaN;
  for (let i = bars.length - 1; i >= 0; i--) if (sess(bars[i].t) !== lastDay) { prev = bars[i].c; break; }
  return { symbol: sym.toUpperCase(), source: `LSE (${market}/${symbol})`, interval, bars, meta: { last: last.c, prev, name: symbol, at: last.t } };
}

/** Last price and previous close from the newest daily candles (a preview, not a download). */
export async function lseQuote(cred: LseCred, sym: string) {
  const { market, symbol } = await lseResolve(cred, sym);
  const j = (await call(cred.key, "/v3/preview", { market, symbol, timeframe: "1d", data: "candles" })) as { rows?: { time: string; close: number }[]; message?: string | null };
  const rows = (j.rows ?? []).filter((r) => Number.isFinite(Number(r.close)));
  if (!rows.length) throw new Error(j.message || `LSE has no daily candles for ${symbol}.`);
  const last = rows[rows.length - 1], prev = rows[rows.length - 2];
  return { last: Number(last.close), prev: prev ? Number(prev.close) : NaN, at: parseTime(last.time), spark: rows.map((r) => Number(r.close)) };
}

type LseOpt = { contract_type: string; strike: number; expiry: string; volume_today: number | null; iv: number | null; delta: number | null; gamma: number | null; greeks_underlying_price: number | null; last_price: number | null };
type LseChainPage = { underlying_price: number | null; contracts: number; returned: number; greeks_as_of: string | null; rows: LseOpt[] };

/**
 * Option chain from the OPRA tape (us_options) with LSE's Greeks. The tape has
 * trades only: no open interest and no bid/ask, so the desk weighs by today's
 * volume (Morphe's default). Greeks are computed twice a day, so they are at
 * least a session old.
 */
export async function lseChain(cred: LseCred, underlying: string, maxExp = 4) {
  const first = (await call(cred.key, "/v3/options/chain", { underlying, max_dte: "14", limit: "1" })) as LseChainPage;
  let spot = Number(first.underlying_price ?? first.rows?.[0]?.greeks_underlying_price);
  if (!Number.isFinite(spot) || spot <= 0) throw new Error(`LSE gave no price for ${underlying}.`);
  const rows: LseOpt[] = [];
  const params = { underlying, max_dte: "14", strike_min: String(Math.floor(spot * 0.92)), strike_max: String(Math.ceil(spot * 1.08)), limit: "5000" };
  for (let offset = 0, page = 0; page < 4; page++) {
    const p = (await call(cred.key, "/v3/options/chain", { ...params, offset: String(offset) })) as LseChainPage;
    rows.push(...(p.rows ?? []));
    offset += p.returned ?? 0;
    if (!p.returned || offset >= p.contracts) break;
  }
  const expiries = [...new Set(rows.map((r) => r.expiry))].sort().slice(0, maxExp);
  const keep = new Set(expiries);
  if (!first.underlying_price) {
    const u = rows.map((r) => Number(r.greeks_underlying_price)).filter((x) => Number.isFinite(x) && x > 0);
    if (u.length) spot = u[u.length - 1];
  }
  const out = rows
    .filter((r) => keep.has(r.expiry) && r.gamma != null && Number.isFinite(Number(r.gamma)))
    .map((r) => ({ strike: Number(r.strike), type: (r.contract_type === "put" ? "put" : "call") as "call" | "put", oi: 0, gamma: Number(r.gamma) || 0, delta: Number(r.delta) || 0, iv: Number(r.iv) || 0, bid: 0, ask: 0, volume: Number(r.volume_today) || 0, expiry: r.expiry }));
  if (!out.length) throw new Error(`LSE has no ${underlying} contracts with Greeks in the next two weeks.`);
  const asOf = first.greeks_as_of ? first.greeks_as_of.slice(0, 16) + " UTC" : "?";
  return { underlying, spot, expiries, rows: out, noOi: true, source: `LSE OPRA tape (Greeks as of ${asOf}; no open interest)` };
}
