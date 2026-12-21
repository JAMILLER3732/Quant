// Market data for the Terminal's functions (server only). Bars come from the
// free delayed Yahoo chart endpoint or from one of the vault's own datasets;
// option chains from a linked Tradier account; positioning from the CFTC.
// Every answer is cached briefly in this process so many panels can share it.

import { type Bar, synthBars } from "./quant";
import { credentials, get } from "./feeds";
import { datasetExists, queryBars } from "@/lib/vault/bars";
import { lseBars, lseChain, lseCred, lseQuote } from "./lse";

const MOCK = process.env.TERMINAL_MOCK === "1"; // local previews without network; never set in production
const SYMBOL = /^[A-Z0-9^=.-]{1,12}$/;
export const FUTURES: Record<string, string> = { NQ: "NQ=F", ES: "ES=F", YM: "YM=F", RTY: "RTY=F", CL: "CL=F", GC: "GC=F", ZN: "ZN=F", "6E": "6E=F" };

const CACHE = new Map<string, { at: number; data: unknown }>();
async function cached<T>(key: string, ttl: number, f: () => Promise<T>): Promise<T> {
  const hit = CACHE.get(key);
  if (hit && Date.now() - hit.at < ttl) return hit.data as T;
  try {
    const data = await f();
    CACHE.set(key, { at: Date.now(), data });
    if (CACHE.size > 400) CACHE.delete(CACHE.keys().next().value as string);
    return data;
  } catch (e) {
    if (hit) return hit.data as T; // serve the last good answer while the source is down
    throw e;
  }
}

export const INTERVALS = { "1m": "7d", "5m": "60d", "15m": "60d", "30m": "60d", "60m": "730d", "1d": "10y" } as const;
export type Interval = keyof typeof INTERVALS;
const RANGES = ["1d", "5d", "7d", "1mo", "3mo", "6mo", "1y", "2y", "5y", "10y", "60d", "730d"];

export function yahooSymbol(sym: string) {
  const s = sym.toUpperCase();
  if (FUTURES[s]) return FUTURES[s];
  if (!SYMBOL.test(s)) throw new Error("Unknown symbol.");
  return s;
}

type YChart = { meta: Record<string, number | string>; timestamp?: number[]; indicators: { quote: { open: (number | null)[]; high: (number | null)[]; low: (number | null)[]; close: (number | null)[]; volume: (number | null)[] }[] } };

function parseChart(r: YChart): { bars: Bar[]; meta: { last: number; prev: number; name: string; at: number } } {
  const q = r.indicators?.quote?.[0];
  const ts = r.timestamp ?? [];
  const bars: Bar[] = [];
  for (let i = 0; i < ts.length; i++) {
    const o = q?.open[i], h = q?.high[i], l = q?.low[i], c = q?.close[i];
    if (o == null || h == null || l == null || c == null) continue;
    bars.push({ t: ts[i] * 1000, o, h, l, c, v: q?.volume[i] ?? 0 });
  }
  const m = r.meta ?? {};
  return { bars, meta: { last: Number(m.regularMarketPrice), prev: Number(m.chartPreviousClose ?? m.previousClose), name: String(m.shortName ?? m.symbol ?? ""), at: Number(m.regularMarketTime ?? 0) * 1000 } };
}

/** OHLCV bars for a symbol (NQ, ES, … or a stock / ETF ticker). */
export async function bars(sym: string, interval: Interval, range?: string) {
  const ys = yahooSymbol(sym);
  const rg = range && RANGES.includes(range) ? range : INTERVALS[interval];
  const ttl = interval === "1d" ? 30 * 60_000 : interval === "1m" ? 20_000 : 60_000;
  // London Strategic Edge first when it's linked in DATA; Yahoo otherwise or if LSE can't answer.
  const lse = MOCK || /[\^=]/.test(sym) ? null : await lseCred().catch(() => null);
  let lseErr: unknown = null;
  if (lse) {
    try {
      return await cached(`lse:${sym.toUpperCase()}:${interval}:${rg}`, Math.max(ttl, 60_000), () => lseBars(lse, sym, interval, rg));
    } catch (e) {
      lseErr = e;
    }
  }
  return cached(`bars:${ys}:${interval}:${rg}`, ttl, async () => {
    if (MOCK) return mockBars(sym, interval);
    if (lseErr) {
      try {
        return await yahooBars(sym, ys, interval, rg);
      } catch {
        throw lseErr;
      }
    }
    return yahooBars(sym, ys, interval, rg);
  });
}

async function yahooBars(sym: string, ys: string, interval: Interval, rg: string) {
  const j = await get(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ys)}?interval=${interval}&range=${rg}&includePrePost=true`);
  const r = j?.chart?.result?.[0];
  if (!r) throw new Error(j?.chart?.error?.description || `No bars for ${sym}.`);
  return { symbol: sym.toUpperCase(), source: "Yahoo (delayed)", interval, ...parseChart(r) };
}

/** Bars from one of the vault's datasets (your own feed or upload). */
export async function datasetBars(id: number, symbol: string | undefined, limit = 20_000) {
  const ds = await datasetExists(id);
  if (!ds) throw new Error("No such dataset.");
  const q = await queryBars(id, { symbol, limit, order: "desc" });
  const b: Bar[] = q.bars.reverse().map((x) => ({ t: new Date(x.t).getTime(), o: x.o, h: x.h, l: x.l, c: x.c, v: x.v ?? 0 }));
  const last = b[b.length - 1];
  return { symbol: q.symbol ?? symbol ?? "", source: `Dataset: ${ds.name}`, interval: "dataset", bars: b, meta: { last: last?.c ?? NaN, prev: NaN, name: ds.name, at: last?.t ?? 0 } };
}

/** Latest price and change for a list of tickers (daily bars, so it works for any listed symbol). */
export async function quotes(symbols: string[]) {
  const list = symbols.slice(0, 60);
  const out: Record<string, { last: number; prev: number; ch: number; spark: number[] } | null> = {};
  const lse = MOCK ? null : await lseCred().catch(() => null);
  if (lse) {
    // Daily previews (JSON calls, not downloads); 60 calls a minute on the free plan, so cached for 5 minutes.
    let j = 0;
    const w = async () => {
      while (j < list.length) {
        const s = list[j++];
        try {
          const q = /[\^=]/.test(s) ? null : await cached(`lseq:${s}`, 5 * 60_000, () => lseQuote(lse, s));
          out[s] = q ? { last: q.last, prev: q.prev, ch: (q.last / q.prev - 1) * 100, spark: q.spark } : null;
        } catch {
          out[s] = null;
        }
      }
    };
    await Promise.all(Array.from({ length: 4 }, w));
    if (Object.values(out).some(Boolean)) return out;
  }
  let i = 0;
  const worker = async () => {
    while (i < list.length) {
      const s = list[i++];
      try {
        const r = await bars(s, "5m", "1d");
        const closes = r.bars.map((b) => b.c);
        const last = r.meta.last || closes[closes.length - 1];
        out[s] = { last, prev: r.meta.prev, ch: (last / r.meta.prev - 1) * 100, spark: closes.filter((_, k) => k % 3 === 0) };
      } catch {
        out[s] = null;
      }
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  return out;
}

/** Daily closes for many tickers, aligned on common dates. */
export async function dailyCloses(symbols: string[], range = "2y") {
  const res = await Promise.all(symbols.slice(0, 30).map((s) => bars(s, "1d", range).then((r) => [s, r.bars] as const).catch(() => [s, [] as Bar[]] as const)));
  const days = (b: Bar[]) => new Map(b.map((x) => [new Date(x.t).toISOString().slice(0, 10), x.c]));
  const maps = res.filter(([, b]) => b.length > 50).map(([s, b]) => [s, days(b)] as const);
  if (!maps.length) return { symbols: [] as string[], dates: [] as string[], closes: [] as number[][] };
  const dates = [...maps[0][1].keys()].filter((d) => maps.every(([, m]) => m.has(d))).sort();
  return { symbols: maps.map(([s]) => s), dates, closes: maps.map(([, m]) => dates.map((d) => m.get(d)!)) };
}

/** CFTC Commitments of Traders (legacy, futures only): speculators' net position. */
const CFTC_CODES: Record<string, string> = { NQ: "209742", ES: "13874A" };
export async function cftc(sym: string) {
  const code = CFTC_CODES[sym.toUpperCase()];
  if (!code) throw new Error("No COT code for that market.");
  return cached(`cftc:${code}`, 6 * 3600_000, async () => {
    if (MOCK) return { rows: Array.from({ length: 156 }, (_, i) => ({ date: new Date(Date.UTC(2024, 0, 2) + i * 7 * 864e5).toISOString().slice(0, 10), net: Math.round(Math.sin(i / 9) * 20000), oi: 260000 })) };
    const q = new URLSearchParams({ cftc_contract_market_code: code, $order: "report_date_as_yyyy_mm_dd DESC", $limit: "260" });
    const rows = await get(`https://publicreporting.cftc.gov/resource/6dca-aqww.json?${q}`);
    if (!Array.isArray(rows)) throw new Error("Unexpected reply from the CFTC.");
    return {
      rows: rows
        .map((r: Record<string, string>) => ({ date: String(r.report_date_as_yyyy_mm_dd ?? "").slice(0, 10), net: Number(r.noncomm_positions_long_all) - Number(r.noncomm_positions_short_all), oi: Number(r.open_interest_all) }))
        .filter((r: { net: number }) => Number.isFinite(r.net))
        .reverse(),
    };
  });
}

/** Option chains with greeks for the nearest expirations, from the linked Tradier account. */
export type ChainRow = { strike: number; type: "call" | "put"; oi: number; gamma: number; delta: number; iv: number; bid: number; ask: number; volume: number; expiry: string };
export async function options(underlying: string, maxExp = 4) {
  const u = underlying.toUpperCase();
  if (!["QQQ", "SPY", "SPX", "NDX", "IWM"].includes(u)) throw new Error("Options are available for QQQ, SPY, SPX, NDX and IWM.");
  return cached(`opt:${u}:${maxExp}`, 5 * 60_000, async () => {
    if (MOCK) return mockChain(u);
    const cred = await credentials("tradier");
    if (!cred) {
      const lse = await lseCred().catch(() => null);
      if (lse) return lseChain(lse, u, maxExp);
      throw new Error("Link Tradier or London Strategic Edge in DATA to read option chains.");
    }
    const base = cred.config.env === "sandbox" ? "https://sandbox.tradier.com" : "https://api.tradier.com";
    const h = { Authorization: `Bearer ${cred.key}` };
    const qj = await get(`${base}/v1/markets/quotes?symbols=${u}`, h);
    const q = Array.isArray(qj?.quotes?.quote) ? qj.quotes.quote[0] : qj?.quotes?.quote;
    const spot = Number(q?.last);
    const ej = await get(`${base}/v1/markets/options/expirations?symbol=${u}&includeAllRoots=true`, h);
    const exps: string[] = (Array.isArray(ej?.expirations?.date) ? ej.expirations.date : ej?.expirations?.date ? [ej.expirations.date] : []).slice(0, maxExp);
    const rows: ChainRow[] = [];
    for (const e of exps) {
      const cj = await get(`${base}/v1/markets/options/chains?symbol=${u}&expiration=${e}&greeks=true`, h);
      const list = Array.isArray(cj?.options?.option) ? cj.options.option : [];
      for (const o of list) {
        if (!o?.greeks) continue;
        rows.push({ strike: Number(o.strike), type: o.option_type === "put" ? "put" : "call", oi: Number(o.open_interest) || 0, gamma: Number(o.greeks.gamma) || 0, delta: Number(o.greeks.delta) || 0, iv: Number(o.greeks.mid_iv) || 0, bid: Number(o.bid) || 0, ask: Number(o.ask) || 0, volume: Number(o.volume) || 0, expiry: e });
      }
    }
    if (!rows.length) throw new Error("Tradier returned no contracts with greeks.");
    return { underlying: u, spot, expiries: exps, rows, source: `Tradier (${cred.config.env === "sandbox" ? "sandbox, delayed" : "live"})` };
  });
}

/** Earnings this week and next from Finnhub, for the index's largest names. */
export async function earnings(symbols: string[]) {
  return cached(`earn:${symbols.join(",")}`, 3 * 3600_000, async () => {
    const cred = await credentials("finnhub");
    if (!cred) throw new Error("Link Finnhub in DATA for the earnings calendar.");
    const from = new Date().toISOString().slice(0, 10);
    const to = new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10);
    const j = await get(`https://finnhub.io/api/v1/calendar/earnings?from=${from}&to=${to}`, { "X-Finnhub-Token": cred.key });
    const set = new Set(symbols);
    const rows = (j?.earningsCalendar ?? []).filter((r: { symbol: string }) => set.has(r.symbol)).map((r: { symbol: string; date: string; hour: string; epsEstimate: number | null; revenueEstimate: number | null }) => ({ symbol: r.symbol, date: r.date, hour: r.hour, eps: r.epsEstimate, rev: r.revenueEstimate }));
    return { rows };
  });
}

/* ---------------- offline preview data ---------------- */
function mockBars(sym: string, interval: Interval) {
  const step = interval === "1d" ? 1440 : interval === "60m" ? 60 : Number(interval.replace("m", ""));
  const n = interval === "1d" ? 1500 : interval === "1m" ? 3000 : 2400;
  const seed = [...sym].reduce((s, c) => s + c.charCodeAt(0), 0);
  const p0 = sym === "NQ" ? 21000 : sym === "ES" ? 6000 : 50 + (seed % 400);
  const start = Math.floor((Date.now() - n * step * 60000) / (step * 60000)) * step * 60000;
  const b = synthBars(n, step, start, seed + step, p0);
  const last = b[b.length - 1];
  return { symbol: sym.toUpperCase(), source: "Preview data (offline)", interval, bars: b, meta: { last: last.c, prev: b[Math.max(0, b.length - 1 - Math.round(1440 / step))].c, name: sym, at: last.t } };
}
function mockChain(u: string) {
  const spot = u === "QQQ" ? 520 : u === "SPY" ? 600 : 6000;
  const rows: ChainRow[] = [];
  const exps = [1, 2, 7, 14].map((d) => new Date(Date.now() + d * 864e5).toISOString().slice(0, 10));
  exps.forEach((e, ei) => {
    for (let k = -30; k <= 30; k++) {
      const strike = Math.round(spot) + k * (u === "SPX" ? 10 : 2);
      const m = (strike - spot) / spot;
      const g = Math.exp(-(m * m) / 0.0008) * 0.04 / (1 + ei);
      rows.push({ strike, type: "call", oi: Math.round(4000 * Math.exp(-Math.abs(k - 5) / 6)), gamma: g, delta: 0.5 - m * 8, iv: 0.18 + Math.abs(m) * 0.6 + ei * 0.005, bid: 1, ask: 1.1, volume: 100, expiry: e });
      rows.push({ strike, type: "put", oi: Math.round(5000 * Math.exp(-Math.abs(k + 6) / 6)), gamma: g, delta: -0.5 - m * 8, iv: 0.2 + Math.abs(m) * 0.8 + ei * 0.005, bid: 1, ask: 1.1, volume: 100, expiry: e });
    }
  });
  return { underlying: u, spot, expiries: exps, rows, source: "Preview data (offline)" };
}
