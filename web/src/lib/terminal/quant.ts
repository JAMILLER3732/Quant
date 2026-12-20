// Quant library for the Terminal: pure functions over OHLCV bars. Nothing
// here fetches; every study the functions show is computed from the bars the
// data connection returned, so it can be tested on its own.
// Run the tests: node --experimental-strip-types src/lib/terminal/quant.test.mjs

export type Bar = { t: number; o: number; h: number; l: number; c: number; v: number };

/* ---------------- basics ---------------- */
export const sum = (a: number[]) => a.reduce((s, x) => s + x, 0);
export const mean = (a: number[]) => (a.length ? sum(a) / a.length : NaN);
export function variance(a: number[]) {
  if (a.length < 2) return NaN;
  const m = mean(a);
  return sum(a.map((x) => (x - m) ** 2)) / (a.length - 1);
}
export const stdev = (a: number[]) => Math.sqrt(variance(a));
export function quantile(a: number[], q: number) {
  const s = a.filter(Number.isFinite).slice().sort((x, y) => x - y);
  if (!s.length) return NaN;
  const p = (s.length - 1) * Math.min(1, Math.max(0, q));
  const lo = Math.floor(p), hi = Math.ceil(p);
  return s[lo] + (s[hi] - s[lo]) * (p - lo);
}
export const median = (a: number[]) => quantile(a, 0.5);
export function skew(a: number[]) {
  const m = mean(a), s = stdev(a);
  return a.length > 2 && s > 0 ? mean(a.map((x) => ((x - m) / s) ** 3)) : NaN;
}
export function kurt(a: number[]) {
  const m = mean(a), s = stdev(a);
  return a.length > 3 && s > 0 ? mean(a.map((x) => ((x - m) / s) ** 4)) - 3 : NaN;
}
export const closes = (b: Bar[]) => b.map((x) => x.c);
export function logret(xs: number[]) {
  const r: number[] = [];
  for (let i = 1; i < xs.length; i++) if (xs[i] > 0 && xs[i - 1] > 0) r.push(Math.log(xs[i] / xs[i - 1]));
  return r;
}
export function diff(xs: number[]) {
  const r: number[] = [];
  for (let i = 1; i < xs.length; i++) r.push(xs[i] - xs[i - 1]);
  return r;
}
export function sma(xs: number[], n: number): (number | null)[] {
  const out: (number | null)[] = [];
  let s = 0;
  for (let i = 0; i < xs.length; i++) {
    s += xs[i];
    if (i >= n) s -= xs[i - n];
    out.push(i >= n - 1 ? s / n : null);
  }
  return out;
}
export function ema(xs: number[], n: number): (number | null)[] {
  const k = 2 / (n + 1);
  const out: (number | null)[] = [];
  let e: number | null = null;
  for (let i = 0; i < xs.length; i++) {
    e = e === null ? xs[i] : xs[i] * k + e * (1 - k);
    out.push(i >= n - 1 ? e : null);
  }
  return out;
}
export function rsi(xs: number[], n = 14): (number | null)[] {
  const out: (number | null)[] = [null];
  let up = 0, dn = 0;
  for (let i = 1; i < xs.length; i++) {
    const d = xs[i] - xs[i - 1];
    const u = Math.max(d, 0), w = Math.max(-d, 0);
    if (i <= n) { up += u / n; dn += w / n; } else { up = (up * (n - 1) + u) / n; dn = (dn * (n - 1) + w) / n; }
    out.push(i >= n ? (dn === 0 ? 100 : 100 - 100 / (1 + up / dn)) : null);
  }
  return out;
}
export function trueRange(b: Bar[]) {
  return b.map((x, i) => (i ? Math.max(x.h - x.l, Math.abs(x.h - b[i - 1].c), Math.abs(x.l - b[i - 1].c)) : x.h - x.l));
}
export function atr(b: Bar[], n = 14) {
  const tr = trueRange(b);
  return tr.length >= n ? mean(tr.slice(-n)) : NaN;
}
export function rollingStd(xs: number[], n: number): (number | null)[] {
  return xs.map((_, i) => (i >= n - 1 ? stdev(xs.slice(i - n + 1, i + 1)) : null));
}

/* ---------------- New York time and sessions ---------------- */
const ET_FMT = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short", hour12: false });
const etCache = new Map<number, { ymd: string; min: number; dow: number }>();
export function et(t: number) {
  const key = Math.floor(t / 60000);
  const hit = etCache.get(key);
  if (hit) return hit;
  const p = Object.fromEntries(ET_FMT.formatToParts(new Date(t)).map((x) => [x.type, x.value]));
  const v = { ymd: `${p.year}-${p.month}-${p.day}`, min: (Number(p.hour) % 24) * 60 + Number(p.minute), dow: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday) };
  if (etCache.size > 50000) etCache.clear();
  etCache.set(key, v);
  return v;
}
/** The Globex trading day a bar belongs to: bars from 18:00 ET count toward the next day. */
export function tradeDay(t: number) {
  const e = et(t);
  if (e.min < 18 * 60) return e.ymd;
  return et(t + 7 * 3600_000).ymd; // 18:00 + 7h lands on the next calendar day in ET
}
export const isRth = (t: number) => { const m = et(t).min; return m >= 570 && m < 960; };
export type SessionName = "asia" | "london" | "ny" | "other";
/** Asia 18:00–03:00, London 03:00–09:30, New York 09:30–17:00 ET. */
export function sessionOf(t: number): SessionName {
  const m = et(t).min;
  if (m >= 18 * 60 || m < 180) return "asia";
  if (m < 570) return "london";
  if (m < 1020) return "ny";
  return "other";
}
export function byDay(b: Bar[]) {
  const days: { day: string; bars: Bar[] }[] = [];
  for (const x of b) {
    const d = tradeDay(x.t);
    if (!days.length || days[days.length - 1].day !== d) days.push({ day: d, bars: [] });
    days[days.length - 1].bars.push(x);
  }
  return days;
}
export function resample(b: Bar[], minutes: number): Bar[] {
  if (minutes <= 1 || !b.length) return b;
  const ms = minutes * 60000;
  const out: Bar[] = [];
  for (const x of b) {
    const k = Math.floor(x.t / ms) * ms;
    const last = out[out.length - 1];
    if (last && last.t === k) { last.h = Math.max(last.h, x.h); last.l = Math.min(last.l, x.l); last.c = x.c; last.v += x.v; }
    else out.push({ t: k, o: x.o, h: x.h, l: x.l, c: x.c, v: x.v });
  }
  return out;
}

/* ---------------- volume profile, VWAP, levels ---------------- */
export type Profile = { step: number; lo: number; prices: number[]; vols: number[]; poc: number; vah: number; val: number; total: number };
export function niceStep(range: number, rows = 60) {
  const raw = range / rows;
  const p = 10 ** Math.floor(Math.log10(raw || 1));
  for (const m of [1, 2, 2.5, 5, 10]) if (raw <= m * p) return m * p;
  return 10 * p;
}
export function profile(b: Bar[], step?: number): Profile | null {
  if (!b.length) return null;
  const hi = Math.max(...b.map((x) => x.h)), lo0 = Math.min(...b.map((x) => x.l));
  const st = step ?? niceStep(hi - lo0);
  const lo = Math.floor(lo0 / st) * st;
  const n = Math.max(1, Math.floor((hi - lo) / st) + 1);
  const vols = new Array(n).fill(0);
  for (const x of b) {
    const a = Math.max(0, Math.floor((x.l - lo) / st)), z = Math.min(n - 1, Math.floor((x.h - lo) / st));
    const per = (x.v || 1) / (z - a + 1);
    for (let i = a; i <= z; i++) vols[i] += per;
  }
  const total = sum(vols);
  let pi = 0;
  for (let i = 1; i < n; i++) if (vols[i] > vols[pi]) pi = i;
  let a = pi, z = pi, acc = vols[pi];
  while (acc < total * 0.7 && (a > 0 || z < n - 1)) {
    const up = z < n - 1 ? vols[z + 1] : -1, dn = a > 0 ? vols[a - 1] : -1;
    if (up >= dn) acc += vols[++z]; else acc += vols[--a];
  }
  return { step: st, lo, prices: vols.map((_, i) => lo + i * st), vols, poc: lo + pi * st, vah: lo + z * st, val: lo + a * st, total };
}
/** Local maxima of a smoothed profile: the session's volume nodes. */
export function volumeNodes(p: Profile, k = 6) {
  const s = p.vols.map((_, i) => mean(p.vols.slice(Math.max(0, i - 2), i + 3)));
  const nodes: { price: number; vol: number }[] = [];
  for (let i = 1; i < s.length - 1; i++) if (s[i] >= s[i - 1] && s[i] > s[i + 1]) nodes.push({ price: p.prices[i], vol: s[i] });
  return nodes.sort((x, y) => y.vol - x.vol).slice(0, k);
}
/** Low-volume nodes: the thin prices between two nodes. */
export function thinNodes(p: Profile, k = 4) {
  const s = p.vols.map((_, i) => mean(p.vols.slice(Math.max(0, i - 2), i + 3)));
  const out: { price: number; vol: number }[] = [];
  for (let i = 2; i < s.length - 2; i++) if (s[i] <= s[i - 1] && s[i] < s[i + 1] && s[i] < median(s)) out.push({ price: p.prices[i], vol: s[i] });
  return out.sort((x, y) => x.vol - y.vol).slice(0, k);
}
export function vwapSeries(b: Bar[]) {
  let pv = 0, vv = 0, p2 = 0;
  return b.map((x) => {
    const tp = (x.h + x.l + x.c) / 3, v = x.v || 1;
    pv += tp * v; vv += v; p2 += tp * tp * v;
    const m = pv / vv;
    const sd = Math.sqrt(Math.max(0, p2 / vv - m * m));
    return { t: x.t, vwap: m, sd };
  });
}

export type Level = { price: number; kind: string; label: string; weight: number };
/** The day's reference prices from the bars alone. */
export function dailyLevels(b: Bar[]): Level[] {
  const days = byDay(b);
  if (!days.length) return [];
  const out: Level[] = [];
  const today = days[days.length - 1];
  const prev = days.length > 1 ? days[days.length - 2] : null;
  const rth = (d: { bars: Bar[] }) => d.bars.filter((x) => isRth(x.t));
  if (prev) {
    const pr = rth(prev).length ? rth(prev) : prev.bars;
    out.push({ price: Math.max(...pr.map((x) => x.h)), kind: "prior", label: "Prior day high", weight: 3 });
    out.push({ price: Math.min(...pr.map((x) => x.l)), kind: "prior", label: "Prior day low", weight: 3 });
    out.push({ price: pr[pr.length - 1].c, kind: "prior", label: "Prior settle", weight: 2 });
    const pp = profile(pr);
    if (pp) {
      out.push({ price: pp.poc, kind: "value", label: "Prior POC", weight: 2.5 });
      out.push({ price: pp.vah, kind: "value", label: "Prior VAH", weight: 2 });
      out.push({ price: pp.val, kind: "value", label: "Prior VAL", weight: 2 });
    }
  }
  const on = today.bars.filter((x) => et(x.t).min < 570 || et(x.t).min >= 18 * 60);
  if (on.length) {
    out.push({ price: Math.max(...on.map((x) => x.h)), kind: "overnight", label: "Overnight high", weight: 2.5 });
    out.push({ price: Math.min(...on.map((x) => x.l)), kind: "overnight", label: "Overnight low", weight: 2.5 });
  }
  const tr = rth(today);
  if (tr.length) {
    out.push({ price: tr[0].o, kind: "open", label: "RTH open", weight: 1.5 });
    const ib = tr.filter((x) => et(x.t).min < 630);
    if (ib.length && tr.length > ib.length) {
      out.push({ price: Math.max(...ib.map((x) => x.h)), kind: "ib", label: "IB high", weight: 1.5 });
      out.push({ price: Math.min(...ib.map((x) => x.l)), kind: "ib", label: "IB low", weight: 1.5 });
    }
  }
  const tp = profile(today.bars);
  if (tp) out.push({ price: tp.poc, kind: "value", label: "Developing POC", weight: 2 });
  const vw = vwapSeries(today.bars);
  if (vw.length) out.push({ price: vw[vw.length - 1].vwap, kind: "vwap", label: "VWAP", weight: 2 });
  const week = days.slice(-5).flatMap((d) => d.bars);
  if (days.length >= 3) {
    out.push({ price: Math.max(...week.map((x) => x.h)), kind: "week", label: "5-day high", weight: 2 });
    out.push({ price: Math.min(...week.map((x) => x.l)), kind: "week", label: "5-day low", weight: 2 });
  }
  return out;
}
/** Swing pivots: a high (low) that is the extreme of `k` bars either side. */
export function pivots(b: Bar[], k = 5) {
  const out: { i: number; price: number; kind: "high" | "low" }[] = [];
  for (let i = k; i < b.length - k; i++) {
    const w = b.slice(i - k, i + k + 1);
    if (b[i].h === Math.max(...w.map((x) => x.h))) out.push({ i, price: b[i].h, kind: "high" });
    if (b[i].l === Math.min(...w.map((x) => x.l))) out.push({ i, price: b[i].l, kind: "low" });
  }
  return out;
}
/** What price did at a level after it was set: touched, held (rejected) or broke. */
export function levelOutcome(b: Bar[], price: number, tol: number) {
  let touches = 0, held = 0, broke = 0;
  for (let i = 0; i < b.length; i++) {
    const x = b[i];
    if (x.l - tol <= price && x.h + tol >= price) {
      touches++;
      const after = b.slice(i + 1, i + 7);
      if (!after.length) continue;
      const from = x.o >= price ? "above" : "below";
      const end = after[after.length - 1].c;
      if ((from === "above" && end > price + tol) || (from === "below" && end < price - tol)) held++;
      else if ((from === "above" && end < price - tol) || (from === "below" && end > price + tol)) broke++;
    }
  }
  return { touches, held, broke };
}
/** Merge levels within `tol` points; the stack's weight is the sum of its members. */
export function confluence(levels: Level[], tol: number) {
  const s = levels.filter((l) => Number.isFinite(l.price)).slice().sort((a, b) => a.price - b.price);
  const groups: { price: number; weight: number; members: Level[] }[] = [];
  for (const l of s) {
    const g = groups[groups.length - 1];
    if (g && l.price - g.members[g.members.length - 1].price <= tol) { g.members.push(l); g.weight += l.weight; g.price = sum(g.members.map((m) => m.price * m.weight)) / g.weight; }
    else groups.push({ price: l.price, weight: l.weight, members: [l] });
  }
  return groups.sort((a, b) => b.weight - a.weight);
}

/* ---------------- regimes and processes ---------------- */
/** Rescaled-range Hurst exponent of a return series. */
export function hurst(r: number[]) {
  if (r.length < 64) return NaN;
  const xs: number[] = [], ys: number[] = [];
  for (let n = 8; n <= r.length / 2; n = Math.floor(n * 1.5)) {
    const rs: number[] = [];
    for (let s = 0; s + n <= r.length; s += n) {
      const w = r.slice(s, s + n), m = mean(w);
      let c = 0, mx = -Infinity, mn = Infinity;
      for (const x of w) { c += x - m; mx = Math.max(mx, c); mn = Math.min(mn, c); }
      const sd = Math.sqrt(sum(w.map((x) => (x - m) ** 2)) / n);
      if (sd > 0) rs.push((mx - mn) / sd);
    }
    if (rs.length) { xs.push(Math.log(n)); ys.push(Math.log(mean(rs))); }
  }
  return slope(xs, ys);
}
/** Detrended fluctuation analysis exponent. */
export function dfa(r: number[]) {
  if (r.length < 64) return NaN;
  const m = mean(r);
  const y: number[] = [];
  let c = 0;
  for (const x of r) { c += x - m; y.push(c); }
  const xs: number[] = [], ys: number[] = [];
  for (let n = 8; n <= r.length / 4; n = Math.floor(n * 1.5)) {
    const f: number[] = [];
    for (let s = 0; s + n <= y.length; s += n) {
      const seg = y.slice(s, s + n), idx = seg.map((_, i) => i);
      const { a, b } = linfit(idx, seg);
      f.push(mean(seg.map((v, i) => (v - (a + b * i)) ** 2)));
    }
    if (f.length) { xs.push(Math.log(n)); ys.push(0.5 * Math.log(mean(f))); }
  }
  return slope(xs, ys);
}
export function linfit(x: number[], y: number[]) {
  const mx = mean(x), my = mean(y);
  let sxy = 0, sxx = 0;
  for (let i = 0; i < x.length; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; }
  const b = sxx ? sxy / sxx : 0;
  return { a: my - b * mx, b };
}
export const slope = (x: number[], y: number[]) => (x.length >= 2 ? linfit(x, y).b : NaN);
export function corr(x: number[], y: number[]) {
  const n = Math.min(x.length, y.length);
  if (n < 3) return NaN;
  const a = x.slice(-n), b = y.slice(-n), ma = mean(a), mb = mean(b);
  let s = 0, sa = 0, sb = 0;
  for (let i = 0; i < n; i++) { s += (a[i] - ma) * (b[i] - mb); sa += (a[i] - ma) ** 2; sb += (b[i] - mb) ** 2; }
  return sa && sb ? s / Math.sqrt(sa * sb) : NaN;
}
/** Lo–MacKinlay variance ratio VR(q): 1 for a random walk. */
export function varianceRatio(r: number[], q: number) {
  if (r.length < q * 4) return NaN;
  const v1 = variance(r);
  const rq: number[] = [];
  for (let i = q; i <= r.length; i++) rq.push(sum(r.slice(i - q, i)));
  return v1 > 0 ? variance(rq) / (q * v1) : NaN;
}
/** Wald–Wolfowitz runs test on signs, as a z-score (negative: fewer runs than chance, trending). */
export function runsZ(r: number[]) {
  const s = r.filter((x) => x !== 0).map((x) => x > 0);
  const n1 = s.filter(Boolean).length, n2 = s.length - n1;
  if (n1 < 5 || n2 < 5) return NaN;
  let runs = 1;
  for (let i = 1; i < s.length; i++) if (s[i] !== s[i - 1]) runs++;
  const n = n1 + n2, mu = (2 * n1 * n2) / n + 1;
  const v = (2 * n1 * n2 * (2 * n1 * n2 - n)) / (n * n * (n - 1));
  return v > 0 ? (runs - mu) / Math.sqrt(v) : NaN;
}
/** Ornstein–Uhlenbeck fit by AR(1) on price: mean, half-life (bars) and the current z-distance. */
export function ouFit(xs: number[]) {
  if (xs.length < 30) return null;
  const { a, b } = linfit(xs.slice(0, -1), xs.slice(1));
  if (!(b > 0 && b < 1)) return { mu: NaN, halfLife: Infinity, z: NaN, b };
  const mu = a / (1 - b);
  const res = xs.slice(1).map((x, i) => x - (a + b * xs[i]));
  const sdEq = stdev(res) / Math.sqrt(1 - b * b);
  return { mu, halfLife: Math.log(2) / -Math.log(b), z: (xs[xs.length - 1] - mu) / sdEq, b };
}
/** Local linear trend Kalman filter: level and slope (points per bar) with the last innovation in σ. */
export function kalmanTrend(xs: number[], q = 0.01) {
  if (xs.length < 10) return null;
  const r = variance(diff(xs)) || 1;
  let l = xs[0], s = 0;
  let P = [[r, 0], [0, r]];
  const Q = [[q * r, 0], [0, q * q * r]];
  const level: number[] = [], sl: number[] = [];
  let lastZ = 0;
  for (const y of xs) {
    // predict
    l = l + s;
    P = [[P[0][0] + 2 * P[0][1] + P[1][1] + Q[0][0], P[0][1] + P[1][1]], [P[0][1] + P[1][1], P[1][1] + Q[1][1]]];
    // update
    const S = P[0][0] + r, k0 = P[0][0] / S, k1 = P[1][0] / S, inn = y - l;
    lastZ = inn / Math.sqrt(S);
    l += k0 * inn; s += k1 * inn;
    P = [[(1 - k0) * P[0][0], (1 - k0) * P[0][1]], [P[1][0] - k1 * P[0][0], P[1][1] - k1 * P[0][1]]];
    level.push(l); sl.push(s);
  }
  return { level, slope: sl, z: lastZ };
}
/** First-passage chance (reflection principle, zero drift) of travelling `dist` within `n` steps of volatility σ. */
export function firstPassage(dist: number, sigma: number, n: number) {
  if (!(sigma > 0) || n <= 0) return NaN;
  return Math.min(1, 2 * (1 - normCdf(Math.abs(dist) / (sigma * Math.sqrt(n)))));
}
export function normCdf(x: number) {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const d = 0.3989423 * Math.exp((-x * x) / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return x > 0 ? 1 - p : p;
}
/** Quantile-band volatility regime of the latest window against history: calm, normal or violent. */
export function volRegime(rv: number[], last: number) {
  const lo = quantile(rv, 1 / 3), hi = quantile(rv, 2 / 3);
  return last <= lo ? "calm" : last >= hi ? "violent" : "normal";
}
/** Page's two-sided CUSUM on standardized returns; alarms at h. */
export function cusum(r: number[], k = 0.5, h = 5) {
  const sd = stdev(r) || 1, m = mean(r);
  let up = 0, dn = 0;
  const alarms: { i: number; side: "up" | "down" }[] = [];
  for (let i = 0; i < r.length; i++) {
    const z = (r[i] - m) / sd;
    up = Math.max(0, up + z - k);
    dn = Math.max(0, dn - z - k);
    if (up > h) { alarms.push({ i, side: "up" }); up = 0; }
    if (dn > h) { alarms.push({ i, side: "down" }); dn = 0; }
  }
  return { up, dn, alarms };
}
/** Lee–Mykland jump test: returns whose size against local bipower volatility is extreme. */
export function jumps(r: number[], k = 16, crit = 4) {
  const out: number[] = [];
  for (let i = k; i < r.length; i++) {
    const w = r.slice(i - k, i);
    let bv = 0;
    for (let j = 1; j < w.length; j++) bv += Math.abs(w[j]) * Math.abs(w[j - 1]);
    const sig = Math.sqrt(bv / (k - 2) * (Math.PI / 2));
    if (sig > 0 && Math.abs(r[i]) / sig > crit) out.push(i);
  }
  return out;
}
/** Realized variance split: total, bipower (continuous) and the jump share. */
export function realized(r: number[]) {
  const rv = sum(r.map((x) => x * x));
  let bv = 0;
  for (let i = 1; i < r.length; i++) bv += Math.abs(r[i]) * Math.abs(r[i - 1]);
  bv *= Math.PI / 2;
  return { rv, bv, jumpShare: rv > 0 ? Math.max(0, (rv - bv) / rv) : NaN };
}
/** HAR-RV one-step forecast from daily realized variances (Corsi). */
export function harForecast(dailyRv: number[]) {
  if (dailyRv.length < 30) return NaN;
  const X: number[][] = [], y: number[] = [];
  for (let t = 22; t < dailyRv.length - 1; t++) {
    X.push([1, dailyRv[t], mean(dailyRv.slice(t - 4, t + 1)), mean(dailyRv.slice(t - 21, t + 1))]);
    y.push(dailyRv[t + 1]);
  }
  const beta = ols(X, y);
  if (!beta) return NaN;
  const t = dailyRv.length - 1;
  const x = [1, dailyRv[t], mean(dailyRv.slice(t - 4, t + 1)), mean(dailyRv.slice(t - 21, t + 1))];
  return Math.max(0, sum(x.map((v, i) => v * beta[i])));
}
export function ols(X: number[][], y: number[]): number[] | null {
  const k = X[0]?.length ?? 0;
  const A = Array.from({ length: k }, () => new Array(k).fill(0));
  const b = new Array(k).fill(0);
  for (let i = 0; i < X.length; i++) for (let p = 0; p < k; p++) { b[p] += X[i][p] * y[i]; for (let q = 0; q < k; q++) A[p][q] += X[i][p] * X[i][q]; }
  return solve(A, b);
}
export function solve(A: number[][], b: number[]): number[] | null {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  return M.map((r, i) => r[n] / M[i][i]);
}

/* ---------------- information and spectrum ---------------- */
/** Normalized permutation entropy (order m): 1 is fully random. */
export function permEntropy(xs: number[], m = 3) {
  if (xs.length < m + 10) return NaN;
  const counts = new Map<string, number>();
  for (let i = 0; i + m <= xs.length; i++) {
    const w = xs.slice(i, i + m);
    const key = w.map((v, j) => [v, j] as const).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((p) => p[1]).join("");
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const n = sum([...counts.values()]);
  let h = 0;
  for (const c of counts.values()) h -= (c / n) * Math.log(c / n);
  let f = 1;
  for (let i = 2; i <= m; i++) f *= i;
  return h / Math.log(f);
}
/** Sample entropy SampEn(m, r·σ). */
export function sampleEntropy(xs: number[], m = 2, rf = 0.2) {
  const n = Math.min(xs.length, 600);
  const x = xs.slice(-n);
  if (n < 50) return NaN;
  const r = rf * stdev(x);
  const count = (mm: number) => {
    let c = 0;
    for (let i = 0; i < n - mm; i++) for (let j = i + 1; j < n - mm; j++) {
      let ok = true;
      for (let k = 0; k < mm; k++) if (Math.abs(x[i + k] - x[j + k]) > r) { ok = false; break; }
      if (ok) c++;
    }
    return c;
  };
  const b = count(m), a = count(m + 1);
  return a > 0 && b > 0 ? -Math.log(a / b) : NaN;
}
/** Lempel–Ziv complexity of the up/down sequence, normalized so a coin is about 1. */
export function lempelZiv(r: number[]) {
  const s = r.filter((x) => x !== 0).map((x) => (x > 0 ? "1" : "0")).join("");
  const n = s.length;
  if (n < 32) return NaN;
  let c = 1, l = 1, i = 0, k = 1, kmax = 1;
  while (true) {
    if (s[i + k - 1] === s[l + k - 1]) { k++; if (l + k > n) { c++; break; } }
    else { kmax = Math.max(k, kmax); i++; if (i === l) { c++; l += kmax; if (l + 1 > n) break; i = 0; k = 1; kmax = 1; } else k = 1; }
  }
  return (c * Math.log2(n)) / n;
}
/** Periodogram of a detrended series: the strongest cycle's period (bars) and its phase (0° crest, 180° trough). */
export function dominantCycle(xs: number[], minP = 6, maxP?: number) {
  const n = xs.length;
  if (n < 32) return null;
  const idx = xs.map((_, i) => i);
  const { a, b } = linfit(idx, xs);
  const d = xs.map((v, i) => v - (a + b * i));
  const top = maxP ?? Math.floor(n / 2);
  let best = { p: NaN, pow: 0, phase: 0 };
  const spectrum: { p: number; pow: number }[] = [];
  for (let p = minP; p <= top; p++) {
    let re = 0, im = 0;
    for (let i = 0; i < n; i++) { const w = (2 * Math.PI * i) / p; re += d[i] * Math.cos(w); im += d[i] * Math.sin(w); }
    const pow = (re * re + im * im) / n;
    spectrum.push({ p, pow });
    if (pow > best.pow) {
      const ang = (2 * Math.PI * (n - 1)) / p - Math.atan2(im, re);
      best = { p, pow, phase: ((((ang * 180) / Math.PI) % 360) + 360) % 360 };
    }
  }
  return { period: best.p, phase: best.phase, spectrum };
}
/** Higuchi fractal dimension: about 1 for a straight path, 1.5 for a random walk, near 2 for very choppy. */
export function fractalDim(xs: number[], kmax = 10) {
  const n = xs.length;
  if (n < kmax * 4) return NaN;
  const lx: number[] = [], ly: number[] = [];
  for (let k = 1; k <= kmax; k++) {
    const L: number[] = [];
    for (let m = 0; m < k; m++) {
      let s = 0;
      const cnt = Math.floor((n - m - 1) / k);
      if (cnt < 1) continue;
      for (let i = 1; i <= cnt; i++) s += Math.abs(xs[m + i * k] - xs[m + (i - 1) * k]);
      L.push((s * (n - 1)) / (cnt * k * k));
    }
    if (L.length) { lx.push(Math.log(1 / k)); ly.push(Math.log(mean(L))); }
  }
  return slope(lx, ly);
}

/* ---------------- tape from bars ---------------- */
/** Bulk volume classification (Easley, López de Prado, O'Hara): buy share of each bar from its standardized move. */
export function bulkBuy(b: Bar[]) {
  const d = diff(b.map((x) => x.c));
  const sd = stdev(d) || 1;
  return b.map((x, i) => {
    const z = i ? (x.c - b[i - 1].c) / sd : 0;
    const buy = x.v * normCdf(z);
    return { buy, sell: x.v - buy, delta: 2 * buy - x.v };
  });
}
export function cvd(b: Bar[]) {
  let c = 0;
  return bulkBuy(b).map((x) => (c += x.delta));
}
/** VPIN over equal-volume buckets from bulk-classified volume. */
export function vpin(b: Bar[], buckets = 50) {
  const bb = bulkBuy(b);
  const totalV = sum(b.map((x) => x.v));
  if (!totalV) return { now: NaN, series: [] as number[] };
  const size = totalV / Math.max(buckets * 2, 20);
  const imb: number[] = [];
  let bv = 0, sv = 0;
  for (const x of bb) {
    bv += x.buy; sv += x.sell;
    if (bv + sv >= size) { imb.push(Math.abs(bv - sv) / (bv + sv)); bv = 0; sv = 0; }
  }
  const series = imb.map((_, i) => (i >= buckets - 1 ? mean(imb.slice(i - buckets + 1, i + 1)) : NaN)).filter(Number.isFinite);
  return { now: series[series.length - 1] ?? mean(imb), series };
}
/** Kyle's λ: points of price change per 1,000 contracts of signed volume. */
export function kyleLambda(b: Bar[]) {
  const bb = bulkBuy(b);
  const dp = diff(b.map((x) => x.c));
  const q = bb.slice(1).map((x) => x.delta / 1000);
  return slope(q, dp);
}
/** Amihud illiquidity: mean |return| per unit of volume (×1e6). */
export function amihud(b: Bar[]) {
  const r = b.slice(1).map((x, i) => (x.v ? Math.abs(Math.log(x.c / b[i].c)) / x.v : NaN)).filter(Number.isFinite);
  return mean(r) * 1e6;
}
/** Order-flow imbalance over the last n bars, −1 (all selling) to +1 (all buying). */
export function ofi(b: Bar[], n = 5) {
  const bb = bulkBuy(b).slice(-n);
  const v = sum(bb.map((x) => x.buy + x.sell));
  return v ? sum(bb.map((x) => x.delta)) / v : NaN;
}
/** Branching ratio of a Hawkes process from the Fano factor of event counts: Var/Mean → 1/(1−n)². */
export function branchingRatio(counts: number[]) {
  const m = mean(counts), v = variance(counts);
  if (!(m > 0) || !(v > 0)) return NaN;
  const f = v / m;
  return f <= 1 ? 0 : Math.min(0.99, 1 - 1 / Math.sqrt(f));
}
/** Directional-change events (intrinsic time) with a threshold θ in points. */
export function directionalChange(xs: number[], theta: number) {
  const ev: { i: number; dir: "up" | "down"; price: number }[] = [];
  if (!xs.length) return ev;
  let mode: "up" | "down" = "up", ext = xs[0];
  for (let i = 1; i < xs.length; i++) {
    const x = xs[i];
    if (mode === "up") { if (x > ext) ext = x; else if (ext - x >= theta) { ev.push({ i, dir: "down", price: x }); mode = "down"; ext = x; } }
    else { if (x < ext) ext = x; else if (x - ext >= theta) { ev.push({ i, dir: "up", price: x }); mode = "up"; ext = x; } }
  }
  return ev;
}
/** Cross-correlation of two return series at lags −k..k: positive lag means a leads b. */
export function leadLag(a: number[], b: number[], k = 5) {
  const n = Math.min(a.length, b.length);
  const x = a.slice(-n), y = b.slice(-n);
  const out: { lag: number; r: number }[] = [];
  for (let L = -k; L <= k; L++) {
    const xs: number[] = [], ys: number[] = [];
    for (let i = 0; i < n; i++) { const j = i + L; if (j >= 0 && j < n) { xs.push(x[i]); ys.push(y[j]); } }
    out.push({ lag: L, r: corr(xs, ys) });
  }
  return out;
}

/* ---------------- analogs (fractals) ---------------- */
export type Analog = { start: number; dist: number; path: number[] };
/** The k closest look-alikes of the last `w` bars (shape of the cumulative return path), and what each did over the next `h` bars, scaled to points at today's price. */
export function analogs(xs: number[], w: number, h: number, k = 30): Analog[] {
  const n = xs.length;
  if (n < w + h + w) return [];
  const shape = (s: number) => {
    const base = xs[s];
    const p = xs.slice(s, s + w).map((v) => Math.log(v / base));
    const sd = stdev(diff(p)) || 1;
    return p.map((v) => v / sd);
  };
  const cur = shape(n - w);
  const last = xs[n - 1];
  const cands: Analog[] = [];
  for (let s = 0; s + w + h < n - w; s++) {
    const sh = shape(s);
    let d = 0;
    for (let i = 0; i < w; i++) d += (sh[i] - cur[i]) ** 2;
    const end = xs[s + w - 1];
    cands.push({ start: s, dist: Math.sqrt(d / w), path: xs.slice(s + w - 1, s + w + h).map((v) => last * (v / end) - last) });
  }
  cands.sort((a, b) => a.dist - b.dist);
  const out: Analog[] = [];
  for (const c of cands) {
    if (out.every((o) => Math.abs(o.start - c.start) >= w)) out.push(c);
    if (out.length >= k) break;
  }
  return out;
}
export function cone(paths: number[][]) {
  const h = Math.min(...paths.map((p) => p.length));
  const qs = [0.05, 0.25, 0.5, 0.75, 0.95];
  return Array.from({ length: h }, (_, i) => qs.map((q) => quantile(paths.map((p) => p[i]), q)));
}
/** Where the analog paths spent their time: density of prices relative to now, in rows of `step` points. */
export function pathDensity(paths: number[][], step: number) {
  const m = new Map<number, number>();
  for (const p of paths) for (const v of p) { const k = Math.round(v / step) * step; m.set(k, (m.get(k) ?? 0) + 1); }
  return [...m.entries()].map(([off, n]) => ({ off, n })).sort((a, b) => a.off - b.off);
}

/* ---------------- matrices ---------------- */
/** Eigen-decomposition of a symmetric matrix (Jacobi). Values sorted descending. */
export function eigSym(A0: number[][]) {
  const n = A0.length;
  const A = A0.map((r) => r.slice());
  const V: number[][] = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)));
  for (let sweep = 0; sweep < 60; sweep++) {
    let off = 0;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) off += A[p][q] ** 2;
    if (off < 1e-12) break;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
      if (Math.abs(A[p][q]) < 1e-15) continue;
      const th = (A[q][q] - A[p][p]) / (2 * A[p][q]);
      const t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1));
      const c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < n; k++) { const akp = A[k][p], akq = A[k][q]; A[k][p] = c * akp - s * akq; A[k][q] = s * akp + c * akq; }
      for (let k = 0; k < n; k++) { const apk = A[p][k], aqk = A[q][k]; A[p][k] = c * apk - s * aqk; A[q][k] = s * apk + c * aqk; }
      for (let k = 0; k < n; k++) { const vkp = V[k][p], vkq = V[k][q]; V[k][p] = c * vkp - s * vkq; V[k][q] = s * vkp + c * vkq; }
    }
  }
  const order = A.map((_, i) => i).sort((a, b) => A[b][b] - A[a][a]);
  return { values: order.map((i) => A[i][i]), vectors: order.map((i) => V.map((r) => r[i])) };
}
export function covMatrix(cols: number[][]) {
  const k = cols.length, n = Math.min(...cols.map((c) => c.length));
  const ms = cols.map((c) => mean(c.slice(-n)));
  return Array.from({ length: k }, (_, i) => Array.from({ length: k }, (_, j) => {
    let s = 0;
    for (let t = 0; t < n; t++) s += (cols[i][cols[i].length - n + t] - ms[i]) * (cols[j][cols[j].length - n + t] - ms[j]);
    return s / (n - 1);
  }));
}
export function corrMatrix(cols: number[][]) {
  const C = covMatrix(cols);
  return C.map((r, i) => r.map((v, j) => v / Math.sqrt(C[i][i] * C[j][j])));
}
/** Kritzman's absorption ratio: share of variance in the top `k` eigenvectors. */
export function absorptionRatio(cols: number[][], k: number) {
  const { values } = eigSym(covMatrix(cols));
  const tot = sum(values);
  return tot > 0 ? sum(values.slice(0, k)) / tot : NaN;
}
/** Kritzman–Li turbulence: Mahalanobis distance of today's returns from the history's mean. */
export function turbulence(cols: number[][], today: number[]) {
  const C = covMatrix(cols);
  const ms = cols.map((c) => mean(c));
  const d = today.map((v, i) => v - ms[i]);
  const x = solve(C, d);
  return x ? sum(x.map((v, i) => v * d[i])) / today.length : NaN;
}

/* ---------------- models ---------------- */
export function sigmoid(z: number) { return 1 / (1 + Math.exp(-z)); }
/** L2-regularized logistic regression on standardized features (Newton steps). */
export function logistic(X: number[][], y: number[], l2 = 1) {
  const k = X[0]?.length ?? 0;
  const mu = Array.from({ length: k }, (_, j) => mean(X.map((r) => r[j])));
  const sd = Array.from({ length: k }, (_, j) => stdev(X.map((r) => r[j])) || 1);
  const Z = X.map((r) => [1, ...r.map((v, j) => (v - mu[j]) / sd[j])]);
  let w = new Array(k + 1).fill(0);
  for (let it = 0; it < 25; it++) {
    const g = new Array(k + 1).fill(0);
    const H = Array.from({ length: k + 1 }, () => new Array(k + 1).fill(0));
    for (let i = 0; i < Z.length; i++) {
      const p = sigmoid(sum(Z[i].map((v, j) => v * w[j])));
      const e = p - y[i], s = p * (1 - p);
      for (let a = 0; a <= k; a++) { g[a] += e * Z[i][a]; for (let b = 0; b <= k; b++) H[a][b] += s * Z[i][a] * Z[i][b]; }
    }
    for (let a = 1; a <= k; a++) { g[a] += l2 * w[a]; H[a][a] += l2; }
    const step = solve(H, g);
    if (!step) break;
    w = w.map((v, j) => v - step[j]);
    if (Math.max(...step.map(Math.abs)) < 1e-6) break;
  }
  const predict = (x: number[]) => sigmoid(w[0] + sum(x.map((v, j) => w[j + 1] * ((v - mu[j]) / sd[j]))));
  return { w, mu, sd, predict };
}
/** Area under the ROC curve (Mann–Whitney). */
export function auc(p: number[], y: number[]) {
  const idx = p.map((_, i) => i).sort((a, b) => p[a] - p[b]);
  let rank = 0, pos = 0, rs = 0;
  for (let i = 0; i < idx.length; i++) {
    rank = i + 1;
    if (y[idx[i]] === 1) { pos++; rs += rank; }
  }
  const neg = y.length - pos;
  return pos && neg ? (rs - (pos * (pos + 1)) / 2) / (pos * neg) : NaN;
}
/** Blocked cross-validation with an embargo either side of each test block: out-of-sample predictions for every row. */
export function blockedCv(X: number[][], y: number[], blocks = 6, embargo = 12, l2 = 1) {
  const n = X.length, size = Math.floor(n / blocks);
  const pred = new Array(n).fill(NaN);
  const folds: { fold: number; auc: number; n: number }[] = [];
  for (let f = 0; f < blocks; f++) {
    const a = f * size, z = f === blocks - 1 ? n : a + size;
    const tr: number[] = [];
    for (let i = 0; i < n; i++) if (i < a - embargo || i >= z + embargo) tr.push(i);
    if (tr.length < 30) continue;
    const m = logistic(tr.map((i) => X[i]), tr.map((i) => y[i]), l2);
    const ps: number[] = [], ys: number[] = [];
    for (let i = a; i < z; i++) { pred[i] = m.predict(X[i]); ps.push(pred[i]); ys.push(y[i]); }
    folds.push({ fold: f + 1, auc: auc(ps, ys), n: z - a });
  }
  return { pred, folds };
}
/** Deterministic PRNG so controls and tests repeat. */
export function rng(seed = 42) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

/* ---------------- options (Morphe's OPT conventions) ---------------- */
export type OptRow = { strike: number; type: "call" | "put"; oi: number; gamma: number; iv?: number; expiry: string; delta?: number; bid?: number; ask?: number; volume?: number };
/**
 * Dealer positioning by strike, on the OPT board's convention: GEX = |γ| × w × 100 × S² × 1%
 * (dollars of delta per 1% move), dealers assumed long every call and short every put, so
 * net = call GEX − put GEX. The flip is where the 5-strike-smoothed net profile changes sign
 * nearest spot; the call wall is the strike with the most call gamma above spot and the put
 * wall the most put gamma below, both outside ±0.25% of spot. `weight` picks open interest or
 * today's traded volume (Morphe's feed has no open interest, so it weights by volume).
 */
export function gex(rows: OptRow[], spot: number, weight: "oi" | "volume" = "oi") {
  const by = new Map<number, { call: number; put: number; oiC: number; oiP: number; dexC: number; dexP: number }>();
  for (const r of rows) {
    const w = weight === "volume" ? r.volume ?? 0 : r.oi;
    const g = Math.abs(r.gamma) * w * 100 * spot * spot * 0.01;
    const d = Math.abs(r.delta ?? 0) * w * 100 * spot;
    const e = by.get(r.strike) ?? { call: 0, put: 0, oiC: 0, oiP: 0, dexC: 0, dexP: 0 };
    if (r.type === "call") { e.call += g; e.oiC += w; e.dexC += d; } else { e.put += g; e.oiP += w; e.dexP += d; }
    by.set(r.strike, e);
  }
  const strikes = [...by.entries()].map(([k, v]) => ({ strike: k, ...v, net: v.call - v.put, dex: v.dexC - v.dexP })).sort((a, b) => a.strike - b.strike);
  const total = sum(strikes.map((s) => s.net));
  const band = spot * 0.0025;
  const above = strikes.filter((s) => s.strike > spot + band), below = strikes.filter((s) => s.strike < spot - band);
  const callWall = above.length ? above.reduce((a, b) => (b.call > a.call ? b : a)).strike : null;
  const putWall = below.length ? below.reduce((a, b) => (b.put > a.put ? b : a)).strike : null;
  const smooth = strikes.map((_, i) => mean(strikes.slice(Math.max(0, i - 2), i + 3).map((s) => s.net)));
  let flip: number | null = null, best = Infinity;
  for (let i = 1; i < smooth.length; i++) {
    if (Math.sign(smooth[i]) !== Math.sign(smooth[i - 1]) && smooth[i] !== 0) {
      const a = strikes[i - 1].strike, b = strikes[i].strike;
      const x = a + ((b - a) * Math.abs(smooth[i - 1])) / (Math.abs(smooth[i - 1]) + Math.abs(smooth[i]));
      if (Math.abs(x - spot) < best) { best = Math.abs(x - spot); flip = x; }
    }
  }
  return { strikes, total, callWall, putWall, flip };
}
/** Black–Scholes delta with r = q = 0. */
export function bsDelta(S: number, K: number, iv: number, tYears: number, type: "call" | "put") {
  const v = Math.min(3, Math.max(0.03, iv)), t = Math.max(tYears, 30 / (365 * 24 * 60));
  const d1 = (Math.log(S / K) + 0.5 * v * v * t) / (v * Math.sqrt(t));
  return type === "call" ? normCdf(d1) : normCdf(d1) - 1;
}
/**
 * What dealers must trade to get there: dealer delta (short the customer side: −calls held by
 * dealers are long, puts short, per the convention above) re-evaluated at prices across ±2% of
 * spot; the flow to a price is minus the change in dealer delta, in futures contracts.
 */
export function hedgeFlow(rows: OptRow[], spot: number, tYears: number, contractShares: number, weight: "oi" | "volume" = "oi", n = 81) {
  const dealerDelta = (S: number) => {
    let d = 0;
    for (const r of rows) {
      const w = weight === "volume" ? r.volume ?? 0 : r.oi;
      if (!w || !(r.iv && r.iv > 0)) continue;
      const del = bsDelta(S, r.strike, r.iv, tYears, r.type);
      d += (r.type === "call" ? 1 : -1) * del * w * 100;
    }
    return d;
  };
  const d0 = dealerDelta(spot);
  return Array.from({ length: n }, (_, i) => {
    const S = spot * (0.98 + (0.04 * i) / (n - 1));
    return { price: S, contracts: -(dealerDelta(S) - d0) / contractShares };
  });
}

/* ---------------- waves (Morphe's FRAC rules) ---------------- */
export type Turn = { i: number; price: number; kind: "H" | "L"; agg: number; move: number; open: boolean };
/**
 * Zigzag at a reversal threshold of `degree` hundredths of a percent (degree ÷ 10,000 of price):
 * a high is confirmed when a later low comes back to the running high × (1 − th), a low when a
 * later high reaches the running low × (1 + th). The turn sits on the bar that set the extreme.
 * agg = bars from the previous opposite turn; open until a later bar trades through it.
 */
export function waves(b: Bar[], degree: number) {
  const turns: Turn[] = [];
  if (b.length < 3) return { turns, inProgress: null as null | { kind: "H" | "L"; price: number; i: number } };
  let dir: "up" | "down" | null = null;
  let hiI = 0, loI = 0;
  for (let i = 1; i < b.length; i++) {
    const th = (degree / 10000) * b[i].c;
    if (b[i].h >= b[hiI].h) hiI = i;
    if (b[i].l <= b[loI].l) loI = i;
    if (dir !== "down" && b[i].l <= b[hiI].h - th * (b[hiI].h / b[i].c) && hiI < i) {
      if (dir === "up" || dir === null) { turns.push({ i: hiI, price: b[hiI].h, kind: "H", agg: 0, move: 0, open: true }); dir = "down"; loI = i; for (let k = hiI; k <= i; k++) if (b[k].l <= b[loI].l) loI = k; }
    } else if (dir !== "up" && b[i].h >= b[loI].l + th * (b[loI].l / b[i].c) && loI < i) {
      if (dir === "down" || dir === null) { turns.push({ i: loI, price: b[loI].l, kind: "L", agg: 0, move: 0, open: true }); dir = "up"; hiI = i; for (let k = loI; k <= i; k++) if (b[k].h >= b[hiI].h) hiI = k; }
    }
  }
  for (let k = 0; k < turns.length; k++) {
    const prev = turns[k - 1];
    turns[k].agg = prev ? Math.max(1, turns[k].i - prev.i) : turns[k].i + 1;
    turns[k].move = prev ? turns[k].price - prev.price : 0;
    const later = b.slice(turns[k].i + 1);
    turns[k].open = turns[k].kind === "H" ? !later.some((x) => x.h > turns[k].price) : !later.some((x) => x.l < turns[k].price);
  }
  const last = turns[turns.length - 1];
  const inProgress = !last ? null : last.kind === "L"
    ? (() => { let j = last.i; for (let k = last.i; k < b.length; k++) if (b[k].h >= b[j].h) j = k; return { kind: "H" as const, price: b[j].h, i: j }; })()
    : (() => { let j = last.i; for (let k = last.i; k < b.length; k++) if (b[k].l <= b[j].l) j = k; return { kind: "L" as const, price: b[j].l, i: j }; })();
  return { turns, inProgress };
}
/** Odds of a leg: share of legs of the same kind in the record that ran at least that many bars (survival function). */
export function legOdds(turns: Turn[], kind: "H" | "L", agg: number) {
  const same = turns.filter((t) => t.kind === kind);
  return same.length ? same.filter((t) => t.agg >= agg).length / same.length : NaN;
}
/** Higher highs (or lower lows) in a row at the end of the record. */
export function waveCount(turns: Turn[]) {
  const hs = turns.filter((t) => t.kind === "H"), ls = turns.filter((t) => t.kind === "L");
  let hh = 0, ll = 0;
  for (let k = hs.length - 1; k > 0 && hs[k].price > hs[k - 1].price; k--) hh++;
  for (let k = ls.length - 1; k > 0 && ls[k].price < ls[k - 1].price; k--) ll++;
  return { hh, ll };
}
/**
 * Percent probable: five rungs a side (80, 50, 20, 10, 5%). An up rung at q is the price a share
 * q of the window's peaks reached or exceeded (measured from each peak's preceding trough, applied
 * to the current pivot); a down rung likewise for troughs. Each cut snaps to the nearest pile of
 * turns within 1/30 of the window's turning range. Piles: peaks (> 10% of the tallest) of a
 * smoothed histogram of turns at degree ×1, ×2, ×4, weighted 1, 2, 4 × √(leg / median leg)
 * clipped 0.5–3. A side with fewer than six turns has no ladder.
 */
export function percentProbable(b: Bar[], degree: number) {
  const qs = [0.8, 0.5, 0.2, 0.1, 0.05];
  const base = waves(b, degree);
  const last = base.turns[base.turns.length - 1];
  if (!last) return { up: [], down: [], piles: [] as { price: number; w: number }[], upPivot: NaN, downPivot: NaN };
  const all = [1, 2, 4].flatMap((m) => {
    const t = waves(b, degree * m).turns;
    const med = median(t.map((x) => Math.abs(x.move)).filter((x) => x > 0)) || 1;
    return t.map((x) => ({ price: x.price, w: m * Math.min(3, Math.max(0.5, Math.sqrt(Math.abs(x.move || med) / med))) }));
  });
  const lo = Math.min(...b.map((x) => x.l)), hi = Math.max(...b.map((x) => x.h));
  const cells = 320, cw = (hi - lo) / cells || 1;
  const h = new Array(cells).fill(0);
  for (const t of all) h[Math.min(cells - 1, Math.max(0, Math.floor((t.price - lo) / cw)))] += t.w;
  const sm = h.map((_, i) => mean(h.slice(Math.max(0, i - 3), i + 4)));
  const top = Math.max(...sm);
  const piles: { price: number; w: number }[] = [];
  for (let i = 1; i < cells - 1; i++) if (sm[i] >= sm[i - 1] && sm[i] > sm[i + 1] && sm[i] > top * 0.1) piles.push({ price: lo + (i + 0.5) * cw, w: sm[i] });
  const snapTol = (hi - lo) / 30;
  const snap = (p: number) => {
    const near = piles.filter((x) => Math.abs(x.price - p) <= snapTol).sort((a, c) => Math.abs(a.price - p) - Math.abs(c.price - p))[0];
    return { price: near?.price ?? p, snapped: !!near, strength: near ? near.w / top : 0 };
  };
  const ups: number[] = [], downs: number[] = [];
  for (let k = 1; k < base.turns.length; k++) {
    const t = base.turns[k], p = base.turns[k - 1];
    if (t.kind === "H") ups.push((t.price - p.price) / p.price); else downs.push((p.price - t.price) / p.price);
  }
  // the up ladder hangs from the latest trough, the down ladder from the latest peak
  // (the leg in progress supplies the one the record has not confirmed yet)
  const ip = base.inProgress;
  const upPivot = last.kind === "L" ? last.price : ip?.price ?? last.price;
  const downPivot = last.kind === "H" ? last.price : ip?.price ?? last.price;
  const up = ups.length >= 6 ? qs.map((q) => ({ q, ...snap(upPivot * (1 + quantile(ups, 1 - q))) })) : [];
  const down = downs.length >= 6 ? qs.map((q) => ({ q, ...snap(downPivot * (1 - quantile(downs, 1 - q))) })) : [];
  return { up, down, piles, upPivot, downPivot };
}
/** FRAC regime strip: MA20 vs MA60 (macro trend) and 20-bar σ of log returns ÷ its 100-bar median (< 0.75 squeeze, > 1.25 expanding). */
export function regimeStrip(b: Bar[]) {
  const c = closes(b);
  const m20 = mean(c.slice(-20)), m60 = mean(c.slice(-60));
  const r = logret(c);
  const sd = r.map((_, i) => (i >= 19 ? stdev(r.slice(i - 19, i + 1)) : NaN)).filter(Number.isFinite);
  const ratio = sd.length ? sd[sd.length - 1] / median(sd.slice(-100)) : NaN;
  return { trend: m20 > m60 ? "up" : m20 < m60 ? "down" : "flat", m20, m60, ratio, vol: ratio < 0.75 ? "squeeze" : ratio > 1.25 ? "expanding" : "normal" };
}

/* ---------------- text ---------------- */
const POS = ["beat", "beats", "surge", "surges", "rally", "rallies", "gain", "gains", "record", "upgrade", "upgraded", "strong", "growth", "rise", "rises", "jumps", "soar", "soars", "bullish", "optimism", "cut rates", "cooling", "eases", "higher", "profit", "boost", "tops", "rebound"];
const NEG = ["miss", "misses", "plunge", "plunges", "fall", "falls", "drop", "drops", "slump", "downgrade", "downgraded", "weak", "recession", "fear", "fears", "selloff", "sell-off", "bearish", "lawsuit", "probe", "hot inflation", "tariff", "tariffs", "lower", "loss", "losses", "cuts jobs", "layoffs", "warns", "crash", "slides", "tumbles"];
/** A plain lexicon score for a headline: −1 to +1. */
export function headlineScore(s: string) {
  const t = ` ${s.toLowerCase()} `;
  let p = 0, n = 0;
  for (const w of POS) if (t.includes(` ${w} `) || t.includes(` ${w},`) || t.includes(` ${w}.`)) p++;
  for (const w of NEG) if (t.includes(` ${w} `) || t.includes(` ${w},`) || t.includes(` ${w}.`)) n++;
  return p + n ? (p - n) / (p + n) : 0;
}

/* ---------------- synthetic bars (tests and the offline preview) ---------------- */
export function synthBars(n: number, stepMin: number, start: number, seed = 7, p0 = 21000): Bar[] {
  const r = rng(seed);
  const out: Bar[] = [];
  let p = p0, vol = 0.0009;
  for (let i = 0; i < n; i++) {
    const t = start + i * stepMin * 60000;
    vol = Math.max(0.0003, Math.min(0.003, vol * (1 + (r() - 0.5) * 0.08)));
    const g = Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(2 * Math.PI * r());
    const o = p;
    p = p * Math.exp(g * vol * Math.sqrt(stepMin / 5) + 0.00001);
    const h = Math.max(o, p) * (1 + r() * vol * 0.6), l = Math.min(o, p) * (1 - r() * vol * 0.6);
    const m = et(t).min;
    const v = Math.round((m >= 570 && m < 960 ? 6000 : 900) * (0.5 + r()) * (stepMin / 5));
    out.push({ t, o: round4(o), h: round4(h), l: round4(l), c: round4(p), v });
  }
  return out;
}
const round4 = (x: number) => Math.round(x * 4) / 4;
