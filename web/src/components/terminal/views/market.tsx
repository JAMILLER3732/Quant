"use client";

// Market functions: PULS, SPEC, MACR, OUTL, ECON and NEWS, plus GAP.

import { useMemo, useState } from "react";
import clsx from "clsx";
import * as q from "@/lib/terminal/quant";
import type { Bar } from "@/lib/terminal/quant";
import { NAMES, PULSE_ASOF, pulse, type Mover } from "@/lib/terminal/pulse";
import type { Pt } from "@/lib/terminal/signals";
import {
  BarsGate, C, Card, Columns, HBars, Heat, Lines, Loading, Meter, Missing, Note, Seg, Source, Spark, Stat, Stats, Table,
  fmtD, fmtN, fmtPct, fmtS, fmtT, tone, useBars, useJson, useLive, type BarsRes, type VP,
} from "../kit";
import { CalendarView, EconView, MacroView } from "./desk";

type Quotes = { quotes: Record<string, { last: number; prev: number; ch: number; spark: number[] } | null> };
type Daily = { symbols: string[]; dates: string[]; closes: number[][] };
const dailyUrl = (s: string[], r = "2y") => `/api/vault/terminal/market?kind=daily&s=${s.join(",")}${r === "5y" ? "&r=5y" : ""}`;
const medAbs = (c: number[], n = 60) => q.median(c.slice(-n - 1).slice(1).map((x, i) => Math.abs(x / c.slice(-n - 1)[i] - 1) * 100));

/* ================= PULS ================= */
export function PulseView({ sym, tab }: VP) {
  const syms = NAMES.map((n) => n.s);
  const qs = useJson<Quotes>(tab <= 1 ? `/api/vault/terminal/market?kind=quotes&s=${syms.join(",")}` : null, 120_000, 60_000);
  const d1 = useJson<Daily>(tab <= 1 ? dailyUrl(syms.slice(0, 30)) : null, 0, 3600_000);
  const d2 = useJson<Daily>(tab <= 1 ? dailyUrl(syms.slice(30)) : null, 0, 3600_000);
  const fut = useBars(sym, "5m", "5d");
  if (tab === 2) return <Earnings />;
  if (tab === 3) return <Positioning sym={sym} />;
  if (qs.err && !qs.data) return <Missing text={`Quotes: ${qs.err}`} />;
  if (!qs.data) return <Loading text="Loading the index's names…" />;
  const nq = fut.data?.meta.last ?? NaN;
  const typical = new Map<string, number>();
  for (const d of [d1.data, d2.data]) if (d) d.symbols.forEach((s, k) => typical.set(s, medAbs(d.closes[k])));
  const rows: Mover[] = NAMES.flatMap((n) => {
    const x = qs.data!.quotes[n.s];
    if (!x || !Number.isFinite(x.ch)) return [];
    const sp = x.spark;
    const bp = n.w * x.ch; // weight % × move % = basis points of the index
    return [{ ...n, move: x.ch, sd: typical.has(n.s) ? x.ch / typical.get(n.s)! : null, bp, pts: (bp / 10000) * nq, m60: sp.length > 4 ? (sp[sp.length - 1] / sp[sp.length - 5] - 1) * 100 : NaN, m15: sp.length > 1 ? (sp[sp.length - 1] / sp[sp.length - 2] - 1) * 100 : NaN, spark: sp }];
  });
  const p = pulse(rows);
  if (tab === 1) {
    return (
      <>
        <Card title="Sectors: index points contributed"><HBars signed rows={p.sectors.map((s) => ({ label: s.sector, value: s.bp, sub: `${s.up}/${s.n} up` }))} fmt={(v) => `${fmtS(v, 1)} bp`} /></Card>
        <Card title="Names, sized by weight">
          <div className="flex flex-wrap gap-1">
            {rows.slice().sort((a, b) => b.w - a.w).map((r) => {
              const a = Math.min(1, Math.abs(r.move) / 3);
              return (
                <div key={r.s} className="rounded-md px-1.5 py-1 text-[11.5px] leading-tight" style={{ flex: `${r.w} 1 ${Math.max(46, r.w * 22)}px`, background: r.move >= 0 ? `rgba(79,227,240,${0.12 + a * 0.6})` : `rgba(255,95,168,${0.12 + a * 0.6})` }}>
                  <b className="block">{r.s}</b><span className="tabular-nums">{fmtS(r.move)}%</span>
                </div>
              );
            })}
          </div>
        </Card>
      </>
    );
  }
  return (
    <>
      <Stats>
        <Stat label="Weighted move" value={`${fmtS(p.index)}%`} tn={p.index} sub={`${fmtS(p.bp, 0)} bp · ${fmtS((p.bp / 10000) * nq, 0)} ${sym === "NQ" ? "NQ" : "NQ-equiv."} pts`} />
        <Stat label="Breadth" value={p.kind} sub={`${p.up}/${p.n} up · ${fmtPct(p.upW, 0)} of weight`} />
        <Stat label="Carried by" value={p.carried.join(", ") || "—"} sub={`${fmtPct(p.carriedShare, 0)} of the move's side`} />
        <Stat label="Dispersion" value={`${fmtN(p.disp)}%`} sub="σ of the names' moves" />
      </Stats>
      <Table
        head={["Name", "Wt", "Move", "σ day", "bp", "NQ pts", "15m", "60m", ""]}
        align={["l"]}
        rows={rows.slice().sort((a, b) => Math.abs(b.bp) - Math.abs(a.bp)).map((r) => [
          <span key="n"><b>{r.s}</b> <span className="text-slate-500">{r.sector}</span></span>, fmtN(r.w, 1), <span key="m" className={tone(r.move)}>{fmtS(r.move)}%</span>,
          r.sd === null ? "—" : <span key="s" className={Math.abs(r.sd) >= 2 ? "font-bold text-[#f4b740]" : ""}>{fmtS(r.sd, 1)}</span>, <span key="b" className={tone(r.bp)}>{fmtS(r.bp, 1)}</span>, fmtS(r.pts, 1), fmtS(r.m15), fmtS(r.m60), <Spark key="sp" values={r.spark} w={70} h={20} />,
        ])}
      />
      <Source>Weights as of {PULSE_ASOF}, {fmtN(p.covered, 1)}% of QQQ. Contribution bp = weight × move; NQ pts = bp ÷ 10,000 × NQ. σ day = move ÷ median absolute daily move over 60 sessions. Broad ≥ 70% of names with the index, narrow ≤ 45%, flat inside ±0.15%.</Source>
    </>
  );
}
function Earnings() {
  const e = useJson<{ rows: { symbol: string; date: string; hour: string; eps: number | null; rev: number | null }[] }>(`/api/vault/terminal/market?kind=earnings&s=${NAMES.map((n) => n.s).join(",")}`, 0, 3600_000);
  if (e.err) return <Missing text={`Earnings: ${e.err}`} />;
  if (!e.data) return <Loading />;
  if (!e.data.rows.length) return <Note>None of the index&apos;s 40 largest names report in the next two weeks.</Note>;
  const w = new Map(NAMES.map((n) => [n.s, n.w]));
  return <Table head={["Date", "Name", "Weight", "When", "EPS est.", "Revenue est."]} align={["l", "l"]} rows={e.data.rows.sort((a, b) => a.date.localeCompare(b.date)).map((r) => [r.date, <b key="s">{r.symbol}</b>, `${fmtN(w.get(r.symbol), 1)}%`, r.hour === "bmo" ? "before open" : r.hour === "amc" ? "after close" : r.hour || "—", fmtN(r.eps), r.rev ? `$${fmtN(r.rev / 1e9, 1)}B` : "—"])} />;
}
function Positioning({ sym }: { sym: string }) {
  const c = useJson<{ rows: { date: string; net: number; oi: number }[] }>(`/api/vault/terminal/market?kind=cftc&sym=${sym}`, 0, 3600_000);
  if (c.err) return <Missing text={`CFTC: ${c.err}`} />;
  if (!c.data) return <Loading />;
  const rows = c.data.rows;
  if (!rows.length) return <Missing text="CFTC: no reports returned." />;
  const net = rows.map((r) => r.net);
  const last = rows[rows.length - 1];
  const h = net.slice(-156);
  const z = (last.net - q.mean(h)) / (q.stdev(h) || 1);
  const pct = h.filter((x) => x <= last.net).length / h.length;
  return (
    <>
      <Stats>
        <Stat label="Speculators net" value={last.net.toLocaleString()} tn={last.net} sub={`week of ${last.date}`} />
        <Stat label="Week change" value={fmtS(last.net - (rows[rows.length - 2]?.net ?? last.net), 0)} tn={last.net - (rows[rows.length - 2]?.net ?? last.net)} />
        <Stat label="3-year z" value={fmtS(z)} sub={`percentile ${fmtPct(pct, 0)}`} />
        <Stat label="Share of open interest" value={fmtPct(last.net / last.oi)} />
      </Stats>
      <Card title="Large speculators' net position (contracts)"><Lines height={200} zero labels={rows.map((r) => r.date)} series={[{ values: net, color: C.amber, name: "Net" }]} /></Card>
      <Note>CFTC Commitments of Traders, legacy futures-only report: non-commercial long minus short. Published Fridays for the Tuesday before. Extremes (|z| ≥ 2) have marked crowded positioning.</Note>
    </>
  );
}

/* ================= SPEC ================= */
const SPEC_SYMS = ["XLK", "XLY", "XLC", "XLF", "XLV", "XLI", "XLE", "XLP", "XLU", "XLB", "XLRE"];
export function spectrum(d: Daily) {
  const rets = d.closes.map((c) => q.logret(c));
  const T = rets[0].length, k = Math.max(1, Math.round(rets.length / 5));
  const win = 250;
  const ar: { t: number; v: number }[] = [], turb: { t: number; v: number }[] = [];
  for (let t = Math.max(win, T - 400); t < T; t++) {
    ar.push({ t, v: q.absorptionRatio(rets.map((r) => r.slice(t - win, t)), k) });
    const hist = rets.map((r) => r.slice(Math.max(0, t - 500), t));
    turb.push({ t, v: q.turbulence(hist, rets.map((r) => r[t])) });
  }
  const arv = ar.map((x) => x.v);
  const shift = (q.mean(arv.slice(-15)) - q.mean(arv.slice(-252))) / (q.stdev(arv.slice(-252)) || 1);
  const tv = turb.map((x) => x.v);
  const turbNow = q.mean(tv.slice(-5));
  const turbPct = tv.slice(-252).filter((x) => x <= turbNow).length / Math.min(252, tv.length);
  const C = q.corrMatrix(rets.map((r) => r.slice(-win)));
  const eig = q.eigSym(C).values;
  const mp = (1 + Math.sqrt(rets.length / win)) ** 2;
  return { ar, turb, shift, turbNow, turbPct, state: `${shift >= 1 ? "tight" : "loose"} · ${turbPct >= 0.8 ? "turbulent" : "calm"}`, C, eig, mp, k, dates: d.dates.slice(1) };
}
function mst(C: number[][]) {
  const n = C.length, inT = new Array(n).fill(false), best = new Array(n).fill(Infinity), par = new Array(n).fill(-1);
  best[0] = 0;
  const edges: [number, number, number][] = [];
  for (let it = 0; it < n; it++) {
    let u = -1;
    for (let i = 0; i < n; i++) if (!inT[i] && (u < 0 || best[i] < best[u])) u = i;
    inT[u] = true;
    if (par[u] >= 0) edges.push([par[u], u, C[par[u]][u]]);
    for (let v = 0; v < n; v++) { const d = Math.sqrt(2 * (1 - C[u][v])); if (!inT[v] && d < best[v]) { best[v] = d; par[v] = u; } }
  }
  return edges;
}
export function SpectrumView({ tab }: VP) {
  const d = useJson<Daily>(dailyUrl(SPEC_SYMS, "5y"), 0, 3600_000);
  const s = useMemo(() => (d.data && d.data.dates.length > 400 ? spectrum(d.data) : null), [d.data]);
  if (d.err) return <Missing text={`Sector closes: ${d.err}`} />;
  if (!d.data) return <Loading text="Loading five years of sector closes…" />;
  if (!s) return <Missing text="Not enough common history across the sector ETFs." data={false} />;
  const labs = s.ar.map((x) => s.dates[x.t]);
  const syms = d.data.symbols;
  const head = (
    <Stats>
      <Stat label="State" value={s.state} />
      <Stat label="Absorption ratio" value={fmtPct(s.ar.at(-1)?.v ?? NaN)} sub={`top ${s.k} of ${syms.length} eigenvectors`} />
      <Stat label="Shift (15d vs 252d)" value={fmtS(s.shift)} sub="z; ≥ 1 = tightening" />
      <Stat label="Turbulence" value={fmtN(s.turbNow)} sub={`percentile ${fmtPct(s.turbPct, 0)} (5-day mean)`} />
    </Stats>
  );
  if (tab === 0) return <>{head}<Card title="Absorption ratio (250-day window)"><Lines height={200} labels={labs} series={[{ values: s.ar.map((x) => x.v * 100), color: C.amber, name: "AR %" }]} /></Card><Note>When a few factors absorb most of the sectors&apos; variance, the market is tightly wound: shocks travel further. The state is tight when the 15-day mean sits a standard deviation or more above the 252-day mean.</Note></>;
  if (tab === 1) return <>{head}<Card title="Turbulence (Mahalanobis distance vs the prior 500 days)"><Columns values={s.turb.map((x) => x.v).slice(-120)} labels={labs.slice(-120)} height={160} color={C.bear} /></Card><Note>Turbulence is how unusual today&apos;s pattern of sector returns is, given their history of co-movement. Turbulent = 5-day mean in the top fifth of the past year.</Note></>;
  if (tab === 2) return <>{head}<Card title="Eigenvalues of the correlation matrix vs the noise edge"><Columns values={s.eig} labels={s.eig.map((_, i) => `λ${i + 1}`)} height={160} hl={0} /></Card><Note>Marchenko–Pastur: eigenvalues of a random correlation matrix of this size stay below {fmtN(s.mp, 2)}. {s.eig.filter((x) => x > s.mp).length} of {s.eig.length} stand above it: those are real common factors; the first is the market itself.</Note></>;
  const ed = mst(s.C);
  const deg = syms.map((_, i) => ed.filter((e) => e[0] === i || e[1] === i).length);
  return (
    <>
      {head}
      <Card title="Correlation (250 days)"><Heat rows={syms} cols={syms} values={s.C} fmt={(v) => fmtN(v, 2)} /></Card>
      <Card title="Minimum spanning tree (strongest links)"><Table head={["Link", "Correlation"]} align={["l"]} rows={ed.sort((a, b) => b[2] - a[2]).map((e) => [`${syms[e[0]]} — ${syms[e[1]]}`, fmtN(e[2])])} /></Card>
      <Note>Hub: {syms[deg.indexOf(Math.max(...deg))]} ({Math.max(...deg)} links). The tree keeps the strongest correlation path linking every sector (distance √(2(1−ρ))).</Note>
    </>
  );
}

/* ================= MACR ================= */
const XA: [string, string][] = [["SPY", "S&P 500"], ["QQQ", "Nasdaq 100"], ["IWM", "Russell 2000"], ["TLT", "20y Treasuries"], ["HYG", "High yield"], ["GLD", "Gold"], ["USO", "Oil"], ["UUP", "Dollar"], ["^VIX", "VIX"]];
export function MacroBoard({ sym, tab }: VP) {
  if (tab === 1) return <CalendarView red={false} />;
  if (tab === 2) return <MacroView />;
  if (tab === 3) return <DaysLike sym={sym} />;
  return <CrossAsset />;
}
function CrossAsset() {
  const s = XA.map((x) => x[0]);
  const qs = useJson<Quotes>(`/api/vault/terminal/market?kind=quotes&s=${s.join(",")}`, 120_000, 60_000);
  const d = useJson<Daily>(dailyUrl(s), 0, 3600_000);
  if (qs.err && !qs.data) return <Missing text={`Quotes: ${qs.err}`} />;
  if (!qs.data) return <Loading />;
  const rows = XA.map(([k, name]) => {
    const x = qs.data!.quotes[k];
    const i = d.data?.symbols.indexOf(k) ?? -1;
    const typ = i >= 0 ? medAbs(d.data!.closes[i]) : NaN;
    return { k, name, ch: x?.ch ?? NaN, z: x ? x.ch / typ : NaN, spark: x?.spark ?? [] };
  });
  const qqq = rows.find((r) => r.k === "QQQ")?.ch ?? NaN, tlt = rows.find((r) => r.k === "TLT")?.ch ?? NaN;
  const reg = !Number.isFinite(qqq) || !Number.isFinite(tlt) ? "—" : qqq >= 0 && tlt >= 0 ? "risk-on, yields falling" : qqq >= 0 ? "risk-on, yields rising" : tlt >= 0 ? "risk-off, flight to bonds" : "everything down: rates pressure";
  return (
    <>
      <Stats><Stat label="Regime (QQQ / TLT)" value={reg} sub={`QQQ ${fmtS(qqq)}% · TLT ${fmtS(tlt)}%`} /></Stats>
      <Table head={["Market", "Day", "z", "Today"]} align={["l"]} rows={rows.map((r) => [<span key="n"><b>{r.k}</b> <span className="text-slate-500">{r.name}</span></span>, <span key="c" className={tone(r.ch)}>{fmtS(r.ch)}%</span>, <span key="z" className={Math.abs(r.z) >= 2 ? "font-bold text-[#f4b740]" : ""}>{fmtS(r.z, 1)}</span>, <Spark key="s" values={r.spark} w={80} h={20} />])} />
      <Note>z = today&apos;s move ÷ the median absolute daily move over 60 sessions; |z| ≥ 2 is an unusual day for that market.</Note>
    </>
  );
}
function DaysLike({ sym }: { sym: string }) {
  const bq = useBars(sym, "60m");
  return (
    <BarsGate q={bq} min={500}>
      {(r) => {
        const res = daysLike(r.bars);
        if (!res) return <Missing text="Not enough sessions with a 9:00 bar." data={false} />;
        return (
          <>
            <Stats>
              <Stat label="Gap at the open" value={`${fmtS(res.today.f[0])} ATR`} />
              <Stat label="Overnight range" value={`${fmtN(res.today.f[1])} ATR`} />
              <Stat label="Where in it" value={fmtPct(res.today.f[2], 0)} sub="0 = overnight low" />
              <Stat label="Neighbours' close" value={`${fmtS(res.med.at(-1))} pt`} sub={`middle half ${fmtS(res.q25.at(-1), 0)} to ${fmtS(res.q75.at(-1), 0)}`} />
            </Stats>
            <Card title="What the 12 most similar sessions did after 9:00 (points)">
              <Lines height={200} zero labels={res.labels} bands={[{ lo: res.q25, hi: res.q75, color: C.blue }]} series={[{ values: res.med, color: C.tx, name: "Median" }, { values: res.today.path, color: C.amber, name: "Today" }]} />
            </Card>
            <Table head={["Session", "Distance", "Close vs 9:00"]} align={["l"]} rows={res.nn.map((n) => [n.day, fmtN(n.d), <span key="c" className={tone(n.path.at(-1))}>{fmtS(n.path.at(-1), 1)}</span>])} />
            <Note>Features at 9:00 in ATR units: the gap from the prior settle, the overnight range and where price sits in it, and the prior session&apos;s range. Paths are scaled to today&apos;s ATR. Hourly bars from {r.source}.</Note>
          </>
        );
      }}
    </BarsGate>
  );
}
function daysLike(b: Bar[]) {
  const days = q.byDay(b);
  const atrD = (i: number) => q.mean(days.slice(Math.max(0, i - 14), i).map((d) => Math.max(...d.bars.map((x) => x.h)) - Math.min(...d.bars.map((x) => x.l))));
  const feats: { day: string; f: number[]; path: number[]; atr: number }[] = [];
  for (let i = 15; i < days.length; i++) {
    const d = days[i].bars, prev = days[i - 1].bars;
    const k = d.findIndex((x) => q.et(x.t).min >= 540 && q.et(x.t).min < 960);
    if (k < 1) continue;
    const a = atrD(i);
    const on = d.slice(0, k), p0 = d[k].o;
    const hi = Math.max(...on.map((x) => x.h)), lo = Math.min(...on.map((x) => x.l));
    const prevR = Math.max(...prev.map((x) => x.h)) - Math.min(...prev.map((x) => x.l));
    const path = d.slice(k).filter((x) => q.et(x.t).min < 960).map((x) => (x.c - p0) / a);
    feats.push({ day: days[i].day, f: [(p0 - prev[prev.length - 1].c) / a, (hi - lo) / a, hi > lo ? (p0 - lo) / (hi - lo) : 0.5, prevR / a], path, atr: a });
  }
  const today = feats[feats.length - 1];
  if (!today || feats.length < 30) return null;
  const hist = feats.slice(0, -1).filter((f) => f.path.length >= 6);
  const nn = hist.map((h) => ({ ...h, d: Math.sqrt(q.sum(h.f.map((v, j) => (v - today.f[j]) ** 2))) })).sort((a, c) => a.d - c.d).slice(0, 12);
  const L = Math.min(...nn.map((n) => n.path.length));
  const pts = nn.map((n) => ({ ...n, path: n.path.slice(0, L).map((v) => v * today.atr) }));
  const at = (p: number) => Array.from({ length: L }, (_, i) => q.quantile(pts.map((n) => n.path[i]), p));
  return { today: { f: today.f, path: today.path.slice(0, L).map((v) => v * today.atr) }, nn: pts, med: at(0.5), q25: at(0.25), q75: at(0.75), labels: Array.from({ length: L }, (_, i) => `${9 + i}:00`) };
}

/* ================= OUTL ================= */
type OptChain = { spot: number; expiries: string[]; rows: (q.OptRow & { iv: number })[] };
export function outlook(b5: Bar[], chain: OptChain | null) {
  const last = b5[b5.length - 1].c, k = last / 21000;
  const days = q.byDay(b5);
  const parts: { model: string; horizon: string; lean: number; why: string }[] = [];
  // Weekly A: options
  if (chain) {
    const g = q.gex(chain.rows, chain.spot);
    const ratio = last / chain.spot;
    const tgt = g.total >= 0 ? (g.flip ?? chain.spot) * ratio : (g.total < 0 && g.putWall ? g.putWall * ratio : last);
    const iv = q.mean(chain.rows.filter((r) => r.expiry === chain.expiries[0] && Math.abs(r.strike / chain.spot - 1) < 0.01).map((r) => r.iv ?? NaN).filter(Number.isFinite));
    const wk = last * iv * Math.sqrt(5 / 252);
    parts.push({ model: "A · Options", horizon: "Weekly", lean: Math.max(-1, Math.min(1, (tgt - last) / (wk || 1))), why: `${g.total >= 0 ? "long gamma: pinned toward the flip" : "short gamma: pulled toward the put wall"} ${fmtN(tgt)}; week range ±${fmtN(wk, 0)}` });
  }
  // Weekly B: the persistent shape of 20 sessions' volume (a stand-in for Morphe's topological model)
  const p20 = q.profile(days.slice(-20).flatMap((d) => d.bars));
  if (p20) {
    const nodes = q.volumeNodes(p20, 4);
    const mag = nodes.sort((a, c) => Math.abs(a.price - last) - Math.abs(c.price - last))[0];
    parts.push({ model: "B · Volume shape", horizon: "Weekly", lean: Math.max(-1, Math.min(1, (mag.price - last) / (150 * k))), why: `nearest heavy 20-session node ${fmtN(mag.price)} (${fmtS(mag.price - last, 0)} pt)` });
  }
  // Daily: Hurst + overnight Poisson field
  const r = q.logret(q.closes(b5.slice(-1440)));
  const h = q.hurst(r);
  const td = days[days.length - 1].bars, on = td.filter((x) => q.et(x.t).min < 570 || q.et(x.t).min >= 1080);
  const sd = q.stdev(r);
  const onR = q.logret(q.closes(on));
  const up = onR.filter((x) => x > 1.5 * sd).length, dn = onR.filter((x) => x < -1.5 * sd).length;
  const onMove = on.length ? on[on.length - 1].c - on[0].o : 0;
  const follow = h > 0.53 ? 1 : h < 0.47 ? -1 : 0;
  parts.push({ model: "Hurst", horizon: "Daily", lean: follow * Math.sign(onMove) * Math.min(1, Math.abs(h - 0.5) * 10), why: `H = ${fmtN(h)} (${h > 0.53 ? "persistent: follow" : h < 0.47 ? "anti-persistent: fade" : "random"}) the overnight move ${fmtS(onMove, 0)} pt` });
  parts.push({ model: "Overnight Poisson field", horizon: "Daily", lean: up + dn ? (up - dn) / (up + dn) : 0, why: `${up} up vs ${dn} down shocks (> 1.5σ) overnight` });
  // Sessions
  const asia = td.filter((x) => q.sessionOf(x.t) === "asia"), lon = td.filter((x) => q.sessionOf(x.t) === "london"), ny = td.filter((x) => q.sessionOf(x.t) === "ny");
  const ou = asia.length > 30 ? q.ouFit(q.closes(asia)) : q.ouFit(q.closes(b5.slice(-60)));
  if (ou && Number.isFinite(ou.z)) parts.push({ model: "Asia · OU", horizon: "Session", lean: Math.max(-1, Math.min(1, -ou.z / 2)), why: `z ${fmtS(ou.z)} from the mean ${fmtN(ou.mu)}, half-life ${Number.isFinite(ou.halfLife) ? fmtN(ou.halfLife, 0) + " bars" : "none"}` });
  const rng = (lon.length ? lon : on);
  if (rng.length) {
    const hi = Math.max(...rng.map((x) => x.h)), lo = Math.min(...rng.map((x) => x.l));
    const s2 = (sd * last) ** 2 * 12;
    const eu = Math.exp(-((hi - last) ** 2) / s2), ed = Math.exp(-((last - lo) ** 2) / s2);
    parts.push({ model: "London · Kramers", horizon: "Session", lean: eu + ed ? (eu - ed) / (eu + ed) : 0, why: `escape odds up ${fmtPct(eu / (eu + ed || 1), 0)} through ${fmtN(hi)} vs down through ${fmtN(lo)}` });
  }
  const nyb = ny.length > 6 ? ny : b5.slice(-78);
  const rr = q.logret(q.closes(nyb));
  const mu = q.mean(rr), s = q.stdev(rr), left = Math.max(1, 78 - ny.length);
  const pUp = q.normCdf((mu * left) / (s * Math.sqrt(left) || 1));
  parts.push({ model: "New York · Fokker–Planck", horizon: "Session", lean: 2 * pUp - 1, why: `drift ${fmtS(mu * 1e4, 2)} bp/bar → ${fmtPct(pUp, 0)} of the mass above here by 4:00` });
  const avg = (hz: string) => { const x = parts.filter((p) => p.horizon === hz); return x.length ? q.mean(x.map((p) => p.lean)) : 0; };
  const weekly = avg("Weekly"), daily = avg("Daily"), session = avg("Session");
  return { parts, weekly, daily, session, g: 0.4 * weekly + 0.6 * daily };
}
export function OutlookView({ sym, tab }: VP) {
  const bq = useBars(sym, "5m");
  const ch = useJson<OptChain>(`/api/vault/terminal/market?kind=options&u=${sym === "NQ" ? "QQQ" : "SPY"}`, 0, 300_000);
  return (
    <BarsGate q={bq} min={1000}>
      {(r) => {
        const o = outlook(r.bars, ch.data);
        const hz = ["Weekly", "Daily", "Session"][tab];
        const list = tab === 3 ? o.parts : o.parts.filter((p) => p.horizon === hz);
        const lean = (v: number) => (v > 0.15 ? "up" : v < -0.15 ? "down" : "neutral");
        return (
          <>
            <Stats>
              <Stat label="Slope g" value={`${fmtS(o.g)} · ${lean(o.g)}`} tn={o.g} sub="0.4 × weekly + 0.6 × daily" />
              <Stat label="Weekly" value={fmtS(o.weekly)} tn={o.weekly} />
              <Stat label="Daily" value={fmtS(o.daily)} tn={o.daily} />
              <Stat label="Session" value={fmtS(o.session)} tn={o.session} />
            </Stats>
            {list.map((p) => (
              <Card key={p.model} title={`${p.horizon} · ${p.model}`} right={<span className={clsx("t-pill", p.lean > 0.15 ? "bull" : p.lean < -0.15 ? "bear" : "")}>{lean(p.lean)} {fmtS(p.lean)}</span>}>
                <Meter value={p.lean} />
                <p className="mt-2 text-[12.5px] text-slate-400">{p.why}</p>
              </Card>
            ))}
            {!ch.data && <Note>Link Tradier in DATA to add the options model to the weekly view.</Note>}
            <Note>Each model gives a lean from −1 to +1. Weekly B stands in for Morphe&apos;s topological model with the shape of 20 sessions&apos; volume; the session models are estimated from 5-minute bars.</Note>
          </>
        );
      }}
    </BarsGate>
  );
}

/* ================= ECON ================= */
export function EconBoard({ tab }: VP) {
  if (tab === 1) return <EconView />;
  if (tab === 2) return <CalendarView red={false} />;
  return <ImpliedPath />;
}
const months = (t: string) => { const m = /([\d.]+)\s*(Mo|Month|Yr|Year)/i.exec(t); return m ? Number(m[1]) * (/^y/i.test(m[2]) ? 12 : 1) : NaN; };
function ImpliedPath() {
  const live = useLive(["treasury", "effr"]);
  const t = live.data<{ curve: { tenor: string; y: number }[]; date: string }>("treasury");
  const ff = live.data<{ effr: Pt[] }>("effr")?.effr.at(-1);
  if (live.loading && !t) return <Loading />;
  if (!t) return <Missing text={`Treasury curve: ${live.err("treasury") ?? "no data"}`} />;
  const bills = t.curve.map((c) => ({ ...c, m: months(c.tenor) })).filter((c) => c.m <= 12).sort((a, b) => a.m - b.m);
  const fwd = bills.slice(1).map((c, i) => ({ from: bills[i].m, to: c.m, f: (c.y * c.m - bills[i].y * bills[i].m) / (c.m - bills[i].m) }));
  return (
    <>
      <Stats>
        <Stat label="Fed funds (EFFR)" value={ff ? `${ff[1].toFixed(2)}%` : "—"} sub={ff?.[0]} />
        <Stat label="12-month bill" value={`${fmtN(bills.at(-1)?.y)}%`} sub={ff ? `${fmtS((((bills.at(-1)?.y ?? NaN) - ff[1]) * 100), 0)} bp vs EFFR` : ""} />
        <Stat label="Implied by a year out" value={ff ? `${fmtS(((fwd.at(-1)?.f ?? NaN) - ff[1]) * 100, 0)} bp` : "—"} sub="forward minus EFFR" />
      </Stats>
      <Card title="Forward rates between bill maturities vs fed funds">
        <Lines height={190} labels={fwd.map((x) => `${x.from}–${x.to}m`)} hlines={ff ? [{ v: ff[1], label: "EFFR", color: C.amber }] : []} series={[{ values: fwd.map((x) => x.f), color: C.blue, name: "Forward %" }]} />
      </Card>
      <Table head={["Window", "Forward", "vs EFFR (bp)", "≈ 25 bp moves"]} align={["l"]} rows={fwd.map((x) => [`${x.from}–${x.to} months`, `${fmtN(x.f)}%`, ff ? fmtS((x.f - ff[1]) * 100, 0) : "—", ff ? fmtS(((x.f - ff[1]) * 100) / 25, 1) : "—"])} />
      <Note>Forward f between maturities t₁ and t₂ = (y₂t₂ − y₁t₁) ÷ (t₂ − t₁), from Treasury bill yields of {t.date}. Bills carry a small term and liquidity premium over expected policy, so read the path&apos;s shape more than its exact level.</Note>
    </>
  );
}

/* ================= NEWS ================= */
type NewsItem = { t: string; title: string; source: string; url: string };
export function NewsBoard() {
  const live = useLive(["finnhub", "gdelt"], 5 * 60_000);
  const fin = live.data<{ items: NewsItem[] }>("finnhub");
  const gd = live.data<{ items: NewsItem[] }>("gdelt");
  const src = fin ?? gd;
  const [only, setOnly] = useState<"all" | "names">("all");
  if (live.loading && !src) return <Loading text="Loading headlines…" />;
  if (!src) return <Missing text={`News: ${[live.err("finnhub"), live.err("gdelt")].filter(Boolean).join(" · ") || "no headlines"}`} />;
  const tag = (title: string) => NAMES.filter((n) => new RegExp(`\\b(${n.s}|${n.name.split(" ")[0]})\\b`, "i").test(title)).map((n) => n.s);
  const items = src.items.slice(0, 80).map((n) => ({ ...n, score: q.headlineScore(n.title), tags: tag(n.title) })).filter((n) => only === "all" || n.tags.length);
  const tone0 = q.mean(items.map((n) => n.score));
  return (
    <>
      <div className="t-row"><Seg small value={only} options={[["all", "All"], ["names", "Index names"]]} onChange={setOnly} /><span className="t-source">tone of the list {fmtS(tone0)} · {fin ? "Finnhub" : "GDELT (link Finnhub for faster headlines)"}</span></div>
      <div className="t-list">
        {items.map((n) => (
          <a key={n.url + n.t} href={n.url} target="_blank" rel="noreferrer" className="block hover:text-white">
            <div className="flex items-start justify-between gap-2">
              <b className="text-[13.5px] leading-snug">{n.title}</b>
              <span className={clsx("t-pill shrink-0", n.score > 0 ? "bull" : n.score < 0 ? "bear" : "")}>{n.score > 0 ? "+" : n.score < 0 ? "−" : "·"}</span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-1 text-[11.5px] text-slate-500">{n.source} · {fmtD(Date.parse(n.t))} {fmtT(Date.parse(n.t))} ET {n.tags.map((t) => <span key={t} className="t-pill !h-5">{t}</span>)}</div>
          </a>
        ))}
      </div>
      <Note>Tone is a plain word count of positive and negative market words, not a model; the chips tie a headline to the index&apos;s 40 largest names.</Note>
    </>
  );
}

/* ================= GAP ================= */
export function GapView({ sym }: VP) {
  const bq = useBars(sym, "60m");
  return (
    <BarsGate q={bq} min={500}>
      {(r: BarsRes) => {
        const b = r.bars;
        const gaps: { t: number; size: number; filled: boolean; fri: number }[] = [];
        for (let i = 1; i < b.length; i++) {
          if (b[i].t - b[i - 1].t < 36 * 3600_000 || q.et(b[i].t).dow !== 0) continue;
          const fri = b[i - 1].c, size = b[i].o - fri;
          const wk = b.slice(i, i + 100).filter((x) => x.t - b[i].t < 5 * 864e5);
          gaps.push({ t: b[i].t, size, fri, filled: size > 0 ? wk.some((x) => x.l <= fri) : wk.some((x) => x.h >= fri) });
        }
        const cur = gaps[gaps.length - 1];
        const sim = cur ? gaps.slice(0, -1).filter((g) => Math.sign(g.size) === Math.sign(cur.size) && Math.abs(g.size) >= Math.abs(cur.size) * 0.5 && Math.abs(g.size) <= Math.abs(cur.size) * 1.5) : [];
        return (
          <>
            {cur ? (
              <Stats>
                <Stat label="This week's gap" value={`${fmtS(cur.size, 1)} pt`} tn={cur.size} sub={`${fmtD(cur.t)} · Friday ${fmtN(cur.fri)}`} />
                <Stat label="Filled?" value={cur.filled ? "yes" : "not yet"} />
                <Stat label="Similar gaps filled" value={sim.length ? fmtPct(sim.filter((g) => g.filled).length / sim.length, 0) : "—"} sub={`${sim.length} of the same side, ½–1½× the size`} />
                <Stat label="All gaps filled" value={fmtPct(gaps.filter((g) => g.filled).length / (gaps.length || 1), 0)} sub={`${gaps.length} weeks`} />
              </Stats>
            ) : <Note>No Sunday reopen in the loaded bars.</Note>}
            <Card title="Weekend gaps (points)"><Columns values={gaps.slice(-52).map((g) => g.size)} labels={gaps.slice(-52).map((g) => fmtD(g.t))} signed height={140} /></Card>
            <Note>Gap = Sunday 6 PM ET open minus Friday&apos;s last price. Filled = traded back to Friday&apos;s price within the week. Hourly bars from {r.source}.</Note>
          </>
        );
      }}
    </BarsGate>
  );
}

