// The study catalogue: every component the Prism library, Signals, Alpha
// Studio and the Desk brief read, computed from intraday bars. Each study is a
// regime (a slow filter), a level (a price) or a trigger (a moment).

import * as q from "./quant";
import type { Bar } from "./quant";

export type StudyKind = "regime" | "level" | "trigger";
export type Study = { id: string; group: string; name: string; sym: string; kind: StudyKind; value: number; text: string; desc: string };

const r2 = (x: number, d = 2) => (Number.isFinite(x) ? x.toFixed(d) : "—");

export const STUDY_GROUPS = ["Topology & geometry", "Physical fields", "Regimes", "Stochastic processes", "Volatility", "Information & chaos", "Spectral", "Microstructure", "Levels"];

/** Every study at the latest bar. `bars` are 1–5 minute bars covering several sessions. */
export function catalogue(bars: Bar[]): Study[] {
  if (bars.length < 120) return [];
  const c = q.closes(bars);
  const last = c[c.length - 1];
  const r = q.logret(c);
  const rr = r.slice(-240);
  const days = q.byDay(bars);
  const today = days[days.length - 1]?.bars ?? [];
  const prof = q.profile(today.length > 10 ? today : bars.slice(-288));
  const out: Study[] = [];
  const add = (s: Study) => out.push(s);
  const barMin = Math.max(1, Math.round((bars[bars.length - 1].t - bars[bars.length - 2].t) / 60000));
  const pts = c.slice(1).map((x, i) => x - c[i]);
  const sig = q.stdev(pts.slice(-120));

  // topology & geometry
  if (prof) {
    const nodes = q.volumeNodes(prof, 6);
    const near = nodes.slice().sort((a, b) => Math.abs(a.price - last) - Math.abs(b.price - last))[0];
    if (near) add({ id: "node", group: "Topology & geometry", name: "Persistent volume node", sym: "pₙ", kind: "level", value: near.price, text: `${r2(Math.abs(near.price - last), 1)} pt ${near.price < last ? "below" : "above"}`, desc: "The nearest price where today's volume kept building: a node of the session profile." });
    const two = nodes.slice(0, 2);
    if (two.length === 2) add({ id: "h0", group: "Topology & geometry", name: "Two-node ratio", sym: "ℓ₂/ℓ₁", kind: "regime", value: two[1].vol / two[0].vol, text: r2(two[1].vol / two[0].vol), desc: "How strongly today's volume is split between two prices: near 0 one dominant price, near 1 two equally heavy ones." });
    add({ id: "islands", group: "Topology & geometry", name: "Volume islands", sym: "β₀", kind: "regime", value: islands(prof), text: String(islands(prof)), desc: "How many separate volume islands the session profile has at half its peak height." });
  }
  const fd = q.fractalDim(c.slice(-120));
  add({ id: "fd", group: "Topology & geometry", name: "Fractal dimension", sym: "D", kind: "regime", value: fd, text: r2(fd), desc: "How jagged the last couple of hours are: about 1 for a straight path, 1.5 for a random walk, near 2 for very choppy." });
  const H = q.hurst(r.slice(-480));
  add({ id: "hurst", group: "Regimes", name: "Hurst exponent", sym: "H", kind: "regime", value: H, text: r2(H), desc: "Whether moves have been continuing (above 0.5) or reversing (below 0.5)." });
  const D = q.dfa(r.slice(-480));
  add({ id: "dfa", group: "Regimes", name: "DFA exponent", sym: "α", kind: "regime", value: D, text: r2(D), desc: "The same question as Hurst, measured with detrended fluctuation analysis; more robust to slow drifts." });

  // physical fields: smoothed profile wells and barriers
  if (prof) {
    const wells = q.volumeNodes(prof, 8), thin = q.thinNodes(prof, 6);
    const below = wells.filter((w) => w.price <= last).sort((a, b) => b.price - a.price)[0];
    const bar = thin.slice().sort((a, b) => Math.abs(a.price - last) - Math.abs(b.price - last))[0];
    if (below) add({ id: "well", group: "Physical fields", name: "Volume potential well", sym: "φ_min", kind: "level", value: below.price, text: `${r2(last - below.price, 1)} pt below`, desc: "The heaviest volume price under the market: where trade has been attracted." });
    if (bar) add({ id: "barrier", group: "Physical fields", name: "Volume barrier", sym: "φ_max", kind: "level", value: bar.price, text: `${r2(Math.abs(bar.price - last), 1)} pt ${bar.price < last ? "below" : "above"}`, desc: "A thin price between two volume wells: little trade happened there, so price tends to cross it fast." });
    const up = wells.filter((w) => w.price > last).reduce((s, w) => s + w.vol / Math.max(1, w.price - last), 0);
    const dn = wells.filter((w) => w.price < last).reduce((s, w) => s + w.vol / Math.max(1, last - w.price), 0);
    const F = up + dn ? (up - dn) / (up + dn) : 0;
    add({ id: "force", group: "Physical fields", name: "Field force", sym: "F", kind: "trigger", value: F, text: r2(F), desc: "Which way the volume field pulls at the current price: positive pulls up, negative pulls down (−1 to +1)." });
  }

  // regimes
  const vr = q.varianceRatio(r.slice(-600), Math.max(2, Math.round(60 / barMin)));
  add({ id: "vr", group: "Regimes", name: "Variance ratio", sym: "VR(q)", kind: "regime", value: vr, text: r2(vr), desc: "Whether hour-long moves are bigger or smaller than short moves would suggest: 1 for a random walk, above 1 trending, below 1 mean-reverting." });
  const rz = q.runsZ(r.slice(-240));
  add({ id: "runs", group: "Regimes", name: "Runs test", sym: "Z_R", kind: "regime", value: rz, text: r2(rz), desc: "Whether up and down bars alternate more (positive) or less (negative) than chance, as a z-score." });
  const dayRv = days.slice(0, -1).map((d) => Math.sqrt(q.realized(q.logret(q.closes(d.bars))).rv));
  const todayRv = Math.sqrt(q.realized(q.logret(q.closes(today))).rv);
  const vreg = dayRv.length >= 5 ? q.volRegime(dayRv, todayRv) : "normal";
  add({ id: "volreg", group: "Regimes", name: "Volatility regime", sym: "ρ_σ", kind: "regime", value: vreg === "calm" ? 0 : vreg === "normal" ? 1 : 2, text: vreg, desc: "Today's realized volatility against the recent sessions: calm, normal or violent." });
  const st = markovState(rr, pts.slice(-240));
  add({ id: "markov", group: "Regimes", name: "Markov state", sym: "Sₜ", kind: "regime", value: st.code, text: st.text, desc: "The latest bar's state: quiet, normal or loud, and up or down." });

  // stochastic processes
  const ou = q.ouFit(c.slice(-240));
  if (ou) {
    add({ id: "ouhl", group: "Stochastic processes", name: "OU half-life", sym: "t½", kind: "regime", value: ou.halfLife * barMin, text: Number.isFinite(ou.halfLife) ? `${Math.round(ou.halfLife * barMin)} min` : "no pull", desc: "How quickly price has been snapping back to its mean, as a half-life." });
    add({ id: "ouz", group: "Stochastic processes", name: "OU z-distance", sym: "z_OU", kind: "trigger", value: ou.z, text: `${r2(ou.z, 1)}σ`, desc: "How far price is stretched from its fitted mean, in units of its usual width." });
  }
  const k = q.kalmanTrend(c.slice(-240));
  if (k) {
    const s = k.slope[k.slope.length - 1] / barMin;
    add({ id: "kslope", group: "Stochastic processes", name: "Kalman trend slope", sym: "v̂", kind: "trigger", value: s, text: `${r2(s)} pt/min`, desc: "The trend speed estimated by a Kalman filter, in points per minute." });
    add({ id: "kz", group: "Stochastic processes", name: "Kalman innovation", sym: "z", kind: "trigger", value: k.z, text: `${r2(k.z, 1)}σ`, desc: "How surprising the last bar was compared with what the filter expected." });
  }
  const fp = q.firstPassage(50, sig, Math.round(60 / barMin));
  add({ id: "fpt", group: "Stochastic processes", name: "First-passage probability", sym: "P(τ≤1h)", kind: "regime", value: fp, text: Number.isFinite(fp) ? `${Math.round(fp * 100)}%` : "—", desc: "The chance price travels 50 points within the next hour at the current volatility." });

  // volatility
  const rvH = Math.sqrt(q.realized(r.slice(-Math.round(60 / barMin))).rv) * last;
  add({ id: "rv", group: "Volatility", name: "Realized volatility (1h)", sym: "√RV", kind: "regime", value: rvH, text: `${r2(rvH, 1)} pt`, desc: "How much price has actually moved over the last hour, as realized volatility in points." });
  const rz2 = q.realized(q.logret(q.closes(today)));
  add({ id: "jump", group: "Volatility", name: "Jump share of variance", sym: "J", kind: "regime", value: rz2.jumpShare, text: `${Math.round(rz2.jumpShare * 100)}%`, desc: "The share of today's variance that came in sudden jumps rather than steady trading." });
  const sk = q.skew(r.slice(-Math.round(60 / barMin))), ku = q.kurt(r.slice(-Math.round(60 / barMin)));
  add({ id: "mom", group: "Volatility", name: "Realized skew · kurtosis", sym: "RSk·RKu", kind: "regime", value: sk, text: `${r2(sk)} · ${r2(ku)}`, desc: "The skew and fat-tailedness of the last hour's returns." });
  const har = q.harForecast(days.map((d) => q.realized(q.logret(q.closes(d.bars))).rv));
  add({ id: "har", group: "Volatility", name: "HAR-RV forecast", sym: "R̂V", kind: "regime", value: Math.sqrt(har) * last, text: Number.isFinite(har) ? `${r2(Math.sqrt(har) * last, 0)} pt` : "needs 30 sessions", desc: "The next session's realized volatility forecast from yesterday, last week and last month (Corsi's HAR model)." });

  // information & chaos
  const pe = q.permEntropy(c.slice(-Math.round(30 / barMin) - 40));
  add({ id: "pe", group: "Information & chaos", name: "Permutation entropy", sym: "H_π", kind: "regime", value: pe, text: r2(pe), desc: "How random the order of recent moves is: 1 is fully random, lower means patterned." });
  const se = q.sampleEntropy(r.slice(-180));
  add({ id: "se", group: "Information & chaos", name: "Sample entropy", sym: "SampEn", kind: "regime", value: se, text: r2(se), desc: "How irregular the last few hours of returns are; lower means more regular." });
  const lz = q.lempelZiv(r.slice(-300));
  add({ id: "lz", group: "Information & chaos", name: "Lempel–Ziv complexity", sym: "c_LZ", kind: "regime", value: lz, text: r2(lz), desc: "How compressible the sequence of up and down bars is: 1 is as random as a coin." });

  // spectral
  const dc = q.dominantCycle(c.slice(-Math.min(c.length, Math.round(240 / barMin))), 4);
  if (dc) {
    add({ id: "cycle", group: "Spectral", name: "Dominant cycle period", sym: "T*", kind: "regime", value: dc.period * barMin, text: `${Math.round(dc.period * barMin)} min`, desc: "The length of the strongest cycle in the last four hours." });
    add({ id: "phase", group: "Spectral", name: "Dominant cycle phase", sym: "φ*", kind: "trigger", value: dc.phase, text: `${Math.round(dc.phase)}°`, desc: "Where price is in the dominant cycle: 0° at the crest, 180° at the trough." });
  }

  // microstructure
  const kl = q.kyleLambda(bars.slice(-240));
  add({ id: "kyle", group: "Microstructure", name: "Kyle lambda", sym: "λ", kind: "regime", value: kl, text: `${r2(kl)} pt/1k`, desc: "How far price moves per 1,000 contracts of net aggressive volume (estimated from the bars): the cost of size right now." });
  const vp = q.vpin(bars.slice(-1500));
  add({ id: "vpin", group: "Microstructure", name: "VPIN", sym: "VPIN", kind: "regime", value: vp.now, text: r2(vp.now), desc: "How one-sided volume has been across equal-volume buckets (bulk-classified): order-flow toxicity." });
  const o = q.ofi(bars, Math.max(1, Math.round(5 / barMin)) * 3);
  add({ id: "ofi", group: "Microstructure", name: "Order-flow imbalance", sym: "OFI", kind: "trigger", value: o, text: r2(o), desc: "Net estimated buying minus selling over the last 15 minutes, −1 (all selling) to +1 (all buying)." });
  const vols = bars.slice(-Math.round(60 / barMin)).map((b) => b.v);
  const base = q.median(today.map((b) => b.v));
  const ai = q.mean(vols.slice(-Math.max(1, Math.round(5 / barMin)))) / (base || 1);
  add({ id: "arrival", group: "Microstructure", name: "Arrival intensity", sym: "λ̂/λ̄", kind: "trigger", value: ai, text: `${r2(ai)}×`, desc: "Volume in the last five minutes against the session's typical bar." });
  const br = q.branchingRatio(bars.slice(-480).map((b) => b.v));
  add({ id: "branch", group: "Microstructure", name: "Self-excitation", sym: "n", kind: "regime", value: br, text: r2(br), desc: "How much trading is triggering more trading (a Hawkes branching ratio from the clustering of volume): near 1 the tape is feeding on itself." });
  const cs = q.cusum(r.slice(-240));
  add({ id: "cusum", group: "Regimes", name: "CUSUM statistic", sym: "S±", kind: "trigger", value: cs.up - cs.dn, text: `${r2(cs.up - cs.dn, 1)}`, desc: "A running sum that grows while moves keep going one way; it alarms at ±5 and resets." });

  // levels
  const vw = q.vwapSeries(today.length ? today : bars.slice(-78));
  const v = vw[vw.length - 1];
  if (v) add({ id: "vwap", group: "Levels", name: "VWAP", sym: "VWAP", kind: "level", value: v.vwap, text: `${r2((last - v.vwap) / (v.sd || 1), 1)}σ from it`, desc: "The session's volume-weighted average price, and how far price is from it in standard deviations." });
  if (prof) add({ id: "poc", group: "Levels", name: "Point of control", sym: "POC", kind: "level", value: prof.poc, text: `${r2(last - prof.poc, 1)} pt`, desc: "The session's heaviest price." });
  return out;
}

function islands(p: q.Profile) {
  const mx = Math.max(...p.vols);
  let n = 0, inside = false;
  for (const v of p.vols) { if (v >= mx / 2 && !inside) { n++; inside = true; } else if (v < mx / 2) inside = false; }
  return n;
}

function markovState(r: number[], pts: number[]) {
  const a = pts.map(Math.abs);
  const lo = q.quantile(a, 1 / 3), hi = q.quantile(a, 2 / 3);
  const x = pts[pts.length - 1] ?? 0;
  const lvl = Math.abs(x) <= lo ? "quiet" : Math.abs(x) >= hi ? "loud" : "normal";
  const code = (lvl === "quiet" ? 0 : lvl === "normal" ? 1 : 2) * (x >= 0 ? 1 : -1);
  return { code, text: `${lvl}, ${x >= 0 ? "up" : "down"}` };
}

/* ---------------- features for models (Alpha Studio, Signals backtests) ---------------- */
export type Feature = { id: string; group: string; name: string; f: (b: Bar[], i: number, ctx: Ctx) => number };
type Ctx = { cvd: number[]; vwap: number[]; tr: number[]; volMed: number[] };

export function context(b: Bar[]): Ctx {
  const cv = q.cvd(b);
  const vw: number[] = [];
  let pv = 0, vv = 0, day = "";
  for (const x of b) {
    const d = q.tradeDay(x.t);
    if (d !== day) { pv = 0; vv = 0; day = d; }
    pv += ((x.h + x.l + x.c) / 3) * (x.v || 1); vv += x.v || 1;
    vw.push(pv / vv);
  }
  const tr = q.trueRange(b);
  const volMed = b.map((_, i) => q.median(b.slice(Math.max(0, i - 100), i + 1).map((x) => x.v)));
  return { cvd: cv, vwap: vw, tr, volMed };
}
const ret = (b: Bar[], i: number, n: number) => (i >= n ? Math.log(b[i].c / b[i - n].c) : 0);
export const FEATURES: Feature[] = [
  { id: "ret1", group: "Price", name: "Return, 1 bar", f: (b, i) => ret(b, i, 1) },
  { id: "ret3", group: "Price", name: "Return, 3 bars", f: (b, i) => ret(b, i, 3) },
  { id: "ret12", group: "Price", name: "Return, 12 bars", f: (b, i) => ret(b, i, 12) },
  { id: "body", group: "Price", name: "Body / range", f: (b, i) => (b[i].h - b[i].l ? (b[i].c - b[i].o) / (b[i].h - b[i].l) : 0) },
  { id: "vwapd", group: "Price", name: "Distance from VWAP", f: (b, i, c) => b[i].c - c.vwap[i] },
  { id: "pos", group: "Price", name: "Position in the day's range", f: (b, i) => { const d = q.tradeDay(b[i].t); let lo = Infinity, hi = -Infinity; for (let j = i; j >= 0 && q.tradeDay(b[j].t) === d; j--) { lo = Math.min(lo, b[j].l); hi = Math.max(hi, b[j].h); } return hi > lo ? (b[i].c - lo) / (hi - lo) : 0.5; } },
  { id: "delta", group: "Order flow", name: "Estimated delta", f: (b, i, c) => (i ? c.cvd[i] - c.cvd[i - 1] : 0) },
  { id: "cvds", group: "Order flow", name: "CVD slope (6 bars)", f: (b, i, c) => (i >= 6 ? c.cvd[i] - c.cvd[i - 6] : 0) },
  { id: "volz", group: "Order flow", name: "Volume vs median", f: (b, i, c) => (c.volMed[i] ? b[i].v / c.volMed[i] : 1) },
  { id: "atr", group: "Structure", name: "ATR 14", f: (b, i, c) => q.mean(c.tr.slice(Math.max(0, i - 13), i + 1)) },
  { id: "rangez", group: "Structure", name: "Range / ATR", f: (b, i, c) => { const a = q.mean(c.tr.slice(Math.max(0, i - 13), i + 1)); return a ? (b[i].h - b[i].l) / a : 1; } },
  { id: "rsi", group: "Structure", name: "RSI 14", f: (b, i) => { const r = q.rsi(b.slice(Math.max(0, i - 40), i + 1).map((x) => x.c)); return r[r.length - 1] ?? 50; } },
  { id: "hsin", group: "Clock", name: "Hour (sine)", f: (b, i) => Math.sin((2 * Math.PI * q.et(b[i].t).min) / 1440) },
  { id: "hcos", group: "Clock", name: "Hour (cosine)", f: (b, i) => Math.cos((2 * Math.PI * q.et(b[i].t).min) / 1440) },
  { id: "ny", group: "Clock", name: "New York session", f: (b, i) => (q.sessionOf(b[i].t) === "ny" ? 1 : 0) },
  { id: "dow", group: "Clock", name: "Weekday", f: (b, i) => q.et(b[i].t).dow },
];
