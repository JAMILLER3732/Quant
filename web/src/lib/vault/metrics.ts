// Trade-list analytics computed in the browser from a pasted trade log.
// Pure functions, no dependencies — tested in metrics.test.mjs.

export type Trade = { t?: string; pnl: number; side?: string; sym?: string };

export type Metrics = Record<string, number | null>;

const TRADING_DAYS = 252;

function mean(xs: number[]): number {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
}

function stdev(xs: number[]): number {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1));
}

function downsideDev(xs: number[]): number {
  if (xs.length < 2) return 0;
  return Math.sqrt(xs.reduce((a, b) => a + Math.min(0, b) ** 2, 0) / (xs.length - 1));
}

export function equityCurve(trades: Trade[], initial = 0): { equity: number[]; drawdown: number[] } {
  const equity: number[] = [];
  const drawdown: number[] = [];
  let eq = initial;
  let peak = initial;
  for (const tr of trades) {
    eq += tr.pnl;
    peak = Math.max(peak, eq);
    equity.push(eq);
    drawdown.push(eq - peak);
  }
  return { equity, drawdown };
}

/** Max peak-to-trough drawdown (as a negative number) of a P&L sequence. */
export function maxDrawdown(pnls: number[], initial = 0): { abs: number; pct: number | null } {
  let eq = initial;
  let peak = initial;
  let dd = 0;
  let ddPct: number | null = initial > 0 ? 0 : null;
  for (const p of pnls) {
    eq += p;
    if (eq > peak) peak = eq;
    dd = Math.min(dd, eq - peak);
    if (ddPct !== null && peak > 0) ddPct = Math.min(ddPct, (eq - peak) / peak);
  }
  return { abs: dd, pct: ddPct };
}

function dailyPnl(trades: Trade[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const tr of trades) {
    if (!tr.t) continue;
    const d = new Date(tr.t);
    if (isNaN(d.getTime())) continue;
    const key = d.toISOString().slice(0, 10);
    m.set(key, (m.get(key) ?? 0) + tr.pnl);
  }
  return m;
}

export function computeMetrics(trades: Trade[], initialCapital?: number | null): Metrics {
  const pnls = trades.map((t) => t.pnl).filter((x) => Number.isFinite(x));
  const n = pnls.length;
  if (n === 0) return {};
  const wins = pnls.filter((p) => p > 0);
  const losses = pnls.filter((p) => p < 0);
  const grossProfit = wins.reduce((a, b) => a + b, 0);
  const grossLoss = losses.reduce((a, b) => a + b, 0);
  const net = grossProfit + grossLoss;
  const avgWin = wins.length ? grossProfit / wins.length : 0;
  const avgLoss = losses.length ? grossLoss / losses.length : 0;
  const cap = initialCapital && initialCapital > 0 ? initialCapital : 0;
  const dd = maxDrawdown(pnls, cap);

  let maxConsec = 0;
  let run = 0;
  for (const p of pnls) {
    run = p < 0 ? run + 1 : 0;
    maxConsec = Math.max(maxConsec, run);
  }

  const sd = stdev(pnls);
  const m: Metrics = {
    net_pnl: net,
    trades: n,
    win_rate: wins.length / n,
    profit_factor: grossLoss < 0 ? grossProfit / -grossLoss : null,
    avg_trade: net / n,
    avg_win: avgWin,
    avg_loss: avgLoss,
    payoff_ratio: avgLoss < 0 ? avgWin / -avgLoss : null,
    expectancy_r: avgLoss < 0 ? net / n / -avgLoss : null,
    max_drawdown: dd.abs,
    max_dd_pct: dd.pct,
    recovery_factor: dd.abs < 0 ? net / -dd.abs : null,
    max_consec_losses: maxConsec,
    largest_loss: losses.length ? Math.min(...losses) : 0,
    t_stat: sd > 0 ? mean(pnls) / (sd / Math.sqrt(n)) : null,
    sharpe: null,
    sortino: null,
    cagr: null,
    calmar: null,
  };

  // Annualized ratios need timestamps: aggregate to daily P&L, filling
  // calendar business days without trades with zero so flat days count.
  const daily = dailyPnl(trades);
  if (daily.size >= 2) {
    const keys = [...daily.keys()].sort();
    const start = new Date(keys[0]);
    const end = new Date(keys[keys.length - 1]);
    const series: number[] = [];
    for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
      const dow = d.getUTCDay();
      const key = d.toISOString().slice(0, 10);
      if (dow === 0 || dow === 6) {
        if (daily.has(key)) series.push(daily.get(key)!);
        continue;
      }
      series.push(daily.get(key) ?? 0);
    }
    const rets = cap > 0 ? series.map((x) => x / cap) : series;
    const sdd = stdev(rets);
    const dsd = downsideDev(rets);
    m.sharpe = sdd > 0 ? (mean(rets) / sdd) * Math.sqrt(TRADING_DAYS) : null;
    m.sortino = dsd > 0 ? (mean(rets) / dsd) * Math.sqrt(TRADING_DAYS) : null;
    const years = (end.getTime() - start.getTime()) / (365.25 * 86400000);
    if (cap > 0 && years > 0 && cap + net > 0) {
      m.cagr = Math.pow((cap + net) / cap, 1 / years) - 1;
      if (dd.pct !== null && dd.pct < 0) m.calmar = m.cagr / -dd.pct;
    }
  } else if (sd > 0) {
    // No timestamps: per-trade Sharpe (not annualized).
    m.sharpe = mean(pnls) / sd;
    const dsd = downsideDev(pnls);
    m.sortino = dsd > 0 ? mean(pnls) / dsd : null;
  }
  return m;
}

/** Deterministic PRNG so Monte Carlo results are reproducible per seed. */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type MonteCarloResult = {
  runs: number;
  ddPercentiles: { p: number; value: number }[];
  netPercentiles: { p: number; value: number }[];
  probLoss: number;
};

/**
 * Trade-order Monte Carlo: resample the trade sequence (bootstrap with
 * replacement) many times to see how bad drawdowns could plausibly get.
 */
export function monteCarlo(pnls: number[], runs = 1000, seed = 42): MonteCarloResult | null {
  if (pnls.length < 5) return null;
  const rnd = mulberry32(seed);
  const dds: number[] = [];
  const nets: number[] = [];
  for (let r = 0; r < runs; r++) {
    let eq = 0;
    let peak = 0;
    let dd = 0;
    for (let i = 0; i < pnls.length; i++) {
      eq += pnls[Math.floor(rnd() * pnls.length)];
      if (eq > peak) peak = eq;
      if (eq - peak < dd) dd = eq - peak;
    }
    dds.push(dd);
    nets.push(eq);
  }
  dds.sort((a, b) => a - b);
  nets.sort((a, b) => a - b);
  const q = (arr: number[], p: number) => arr[Math.min(arr.length - 1, Math.max(0, Math.floor(p * arr.length)))];
  return {
    runs,
    // drawdowns are negative: the 5th percentile is the "95% worst case"
    ddPercentiles: [0.5, 0.25, 0.05, 0.01].map((p) => ({ p: 1 - p, value: q(dds, p) })),
    netPercentiles: [0.05, 0.25, 0.5, 0.75, 0.95].map((p) => ({ p, value: q(nets, p) })),
    probLoss: nets.filter((x) => x < 0).length / runs,
  };
}

export function histogram(xs: number[], bins = 20): { x0: number; x1: number; count: number }[] {
  if (!xs.length) return [];
  const lo = Math.min(...xs);
  const hi = Math.max(...xs);
  if (lo === hi) return [{ x0: lo, x1: hi, count: xs.length }];
  const w = (hi - lo) / bins;
  const out = Array.from({ length: bins }, (_, i) => ({ x0: lo + i * w, x1: lo + (i + 1) * w, count: 0 }));
  for (const x of xs) out[Math.min(bins - 1, Math.floor((x - lo) / w))].count++;
  return out;
}

const NUM = /^[-+]?\$?\(?[-+]?[\d,]*\.?\d+(?:e[-+]?\d+)?\)?$/i;

function parseNum(s: string): number | null {
  let t = s.trim().replace(/[$,\s]/g, "");
  if (!t) return null;
  let neg = false;
  if (t.startsWith("(") && t.endsWith(")")) {
    neg = true;
    t = t.slice(1, -1);
  }
  const v = Number(t);
  if (!Number.isFinite(v)) return null;
  return neg ? -v : v;
}

/** Split one CSV line on `d`, honoring double-quoted fields ("a,b" and ""). */
function splitQuoted(line: string, d: string): string[] {
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') q = false;
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === d) { out.push(cur); cur = ""; }
    else cur += ch;
  }
  out.push(cur);
  return out;
}

export type ParseResult = { trades: Trade[]; errors: string[]; columns: string[] };

/**
 * Parse a pasted trade log (CSV/TSV/semicolon, from any platform export) or
 * a plain column of P&L numbers. Recognized headers (case-insensitive):
 * pnl/profit/p&l/net/netprofit, date/time/exit time/close time, side/direction,
 * symbol/instrument. `cumulative` treats the numbers as an equity curve.
 */
export function parseTrades(text: string, cumulative = false): ParseResult {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const errors: string[] = [];
  if (!lines.length) return { trades: [], errors, columns: [] };
  const delim = [",", "\t", ";", "|"].map((d) => ({ d, n: splitQuoted(lines[0], d).length })).sort((a, b) => b.n - a.n)[0];
  const split = (l: string) => (delim.n > 1 ? splitQuoted(l, delim.d) : [l.replace(/^"|"$/g, "")]).map((c) => c.trim());
  const first = split(lines[0]);
  const isNum = (c: string) => NUM.test(c.replace(/\s/g, ""));
  const isDate = (c: string) => /[-/:]/.test(c) && !isNum(c) && !isNaN(Date.parse(c));
  const hasHeader = first.some((c) => c && !isNum(c) && !isDate(c));
  const header = hasHeader ? first.map((h) => h.toLowerCase()) : [];
  const find = (...names: RegExp[]) => header.findIndex((h) => names.some((n) => n.test(h)));
  let pnlIdx = hasHeader ? find(/^(net\s*)?(pnl|p&l|p\/l|profit|net\s*profit|profit\s*\/\s*loss|realized|pl)$/, /pnl|profit|p&l/) : -1;
  const tIdx = hasHeader ? find(/exit.*(time|date)|close.*(time|date)/, /^(date|time|datetime|timestamp)$/, /date|time/) : -1;
  const sideIdx = hasHeader ? find(/^(side|direction|market pos.*|type|position)$/) : -1;
  const symIdx = hasHeader ? find(/^(symbol|instrument|contract|ticker)$/) : -1;

  const body = hasHeader ? lines.slice(1) : lines;
  if (!hasHeader) {
    // Headerless: last numeric column is P&L; first date-like column is time.
    const cells = split(body[0]);
    pnlIdx = -1;
    for (let i = cells.length - 1; i >= 0; i--) if (isNum(cells[i])) { pnlIdx = i; break; }
  }
  const tGuess = !hasHeader ? split(body[0]).findIndex(isDate) : tIdx;
  if (pnlIdx < 0) {
    errors.push("Could not find a P&L column. Name it pnl / profit / net profit, or paste a single column of numbers.");
    return { trades: [], errors, columns: header };
  }
  const trades: Trade[] = [];
  let prev: number | null = null;
  body.forEach((line, i) => {
    const c = split(line);
    const v = parseNum(c[pnlIdx] ?? "");
    if (v === null) {
      if (errors.length < 5) errors.push(`Row ${i + 1 + (hasHeader ? 1 : 0)}: '${c[pnlIdx] ?? ""}' is not a number — skipped.`);
      return;
    }
    let pnl = v;
    if (cumulative) {
      pnl = prev === null ? 0 : v - prev;
      prev = v;
      if (trades.length === 0 && pnl === 0 && i === 0) {
        // first equity point is the baseline, not a trade
        return;
      }
    }
    const tr: Trade = { pnl };
    if (tGuess >= 0 && c[tGuess]) tr.t = c[tGuess];
    if (sideIdx >= 0 && c[sideIdx]) tr.side = c[sideIdx];
    if (symIdx >= 0 && c[symIdx]) tr.sym = c[symIdx];
    trades.push(tr);
  });
  return { trades, errors, columns: header };
}
