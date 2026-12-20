"use client";

// Studies: PRSM, SWNG, FRAC, GRAV, VISN, SCRP, RSCH and ALPH.

import { useMemo, useState } from "react";
import clsx from "clsx";
import * as q from "@/lib/terminal/quant";
import type { Bar } from "@/lib/terminal/quant";
import { levelBook } from "@/lib/terminal/levels";
import { FEATURES, STUDY_GROUPS, catalogue, context } from "@/lib/terminal/studies";
import { EXAMPLES, FUNCS, runScript } from "@/lib/terminal/script";
import {
  BarsGate, C, Candles, Card, Columns, HBars, Heat, Lines, Loading, Missing, Note, SERIES, Seg, Source, Stat, Stats, Table,
  fmtD, fmtN, fmtPct, fmtS, fmtT, useBars, useDesk, useJson, type BarsRes, type VP,
} from "../kit";
import { downloadText, useItems } from "./shared";

/* ================= PRSM ================= */
export function PrismView({ sym }: VP) {
  const bq = useBars(sym, "5m");
  const [g, setG] = useState("All");
  return (
    <BarsGate q={bq} min={300}>
      {(r) => {
        const st = catalogue(r.bars.slice(-2000));
        const groups = ["All", ...STUDY_GROUPS.filter((x) => st.some((s) => s.group === x))];
        return (
          <>
            <div className="t-row"><select className="t-select" value={g} onChange={(e) => setG(e.target.value)}>{groups.map((x) => <option key={x}>{x}</option>)}</select><span className="t-source">{st.length} studies at {fmtT(r.bars[r.bars.length - 1].t)} ET</span></div>
            <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))" }}>
              {st.filter((s) => g === "All" || s.group === g).map((s) => (
                <div key={s.id} className="t-card grid content-start gap-1">
                  <div className="flex items-center justify-between gap-2"><span className="t-kick">{s.group}</span><span className={clsx("t-pill !h-5", s.kind === "regime" ? "" : s.kind === "level" ? "amber" : "bull")}>{s.kind}</span></div>
                  <div className="flex items-baseline justify-between gap-2"><b className="text-[14px]">{s.name}</b><span className="font-mono text-[12px] text-slate-500">{s.sym}</span></div>
                  <div className="text-[20px] font-bold tabular-nums">{s.text}</div>
                  <p className="text-[12px] leading-snug text-slate-400">{s.desc}</p>
                </div>
              ))}
            </div>
          </>
        );
      }}
    </BarsGate>
  );
}

/* ================= SWNG ================= */
const SECTORS = ["XLK", "XLY", "XLC", "XLF", "XLV", "XLI", "XLE", "XLP", "XLU", "XLB", "XLRE"];
export function SwingView({ sym, tab }: VP) {
  const bq = useBars(sym, "1d");
  const sec = useJson<{ symbols: string[]; dates: string[]; closes: number[][] }>(tab === 3 ? `/api/vault/terminal/market?kind=daily&s=SPY,QQQ,${SECTORS.join(",")}` : null, 0, 600_000);
  return (
    <BarsGate q={bq} min={250}>
      {(r) => {
        const b = r.bars, c = q.closes(b), last = c[c.length - 1];
        if (tab === 0) {
          const m20 = q.sma(c, 20), m50 = q.sma(c, 50), m200 = q.sma(c, 200);
          const rs = q.regimeStrip(b);
          const h = q.hurst(q.logret(c).slice(-500));
          const sl = (m: (number | null)[]) => { const a = m[m.length - 1], z = m[m.length - 11]; return a !== null && z !== null ? ((a - z) / z) * 100 : NaN; };
          return (
            <>
              <Stats>
                <Stat label="vs 20-day" value={fmtS((last / (m20.at(-1) ?? NaN) - 1) * 100)} tn={last - (m20.at(-1) ?? last)} sub={`slope ${fmtS(sl(m20))}% / 10d`} />
                <Stat label="vs 50-day" value={fmtS((last / (m50.at(-1) ?? NaN) - 1) * 100)} tn={last - (m50.at(-1) ?? last)} sub={`slope ${fmtS(sl(m50))}%`} />
                <Stat label="vs 200-day" value={fmtS((last / (m200.at(-1) ?? NaN) - 1) * 100)} tn={last - (m200.at(-1) ?? last)} sub={`slope ${fmtS(sl(m200))}%`} />
                <Stat label="Regime" value={`${rs.trend} · ${rs.vol}`} sub={`σ ratio ${fmtN(rs.ratio)}`} />
                <Stat label="Hurst (2y)" value={fmtN(h)} sub={h > 0.53 ? "trending" : h < 0.47 ? "mean-reverting" : "random"} />
              </Stats>
              <Candles bars={b} height={360} initial={250} lines={[{ values: m20, color: C.blue, name: "20d" }, { values: m50, color: C.amber, name: "50d" }, { values: m200, color: C.violet, name: "200d" }]} />
            </>
          );
        }
        if (tab === 1) {
          const pv = q.pivots(b, 5).slice(-14).reverse();
          const w = q.waves(b.slice(-500), 300);
          const wc = q.waveCount(w.turns);
          return (
            <>
              <Stats>
                <Stat label="Higher highs in a row" value={wc.hh} />
                <Stat label="Lower lows in a row" value={wc.ll} />
                <Stat label="Leg in progress" value={w.inProgress ? `to ${w.inProgress.kind === "H" ? "a high" : "a low"}` : "—"} sub={w.inProgress ? fmtN(w.inProgress.price) : ""} />
              </Stats>
              <Candles bars={b} height={320} initial={250} marks={q.pivots(b, 5).map((p) => ({ i: p.i, price: p.price, up: p.kind === "low" }))} />
              <Table head={["Date", "Swing", "Price", "From now"]} align={["l", "l"]} rows={pv.map((p) => [fmtD(b[p.i].t), p.kind, fmtN(p.price), fmtS(((p.price - last) / last) * 100) + "%"])} />
              <Note>Swing points are the highest high or lowest low of five sessions either side. The wave count uses a 3% reversal.</Note>
            </>
          );
        }
        if (tab === 2) {
          const r1 = q.logret(c);
          const atr = [q.atr(b, 14)];
          const rng = b.map((x) => x.h - x.l);
          const rv20 = q.stdev(r1.slice(-20)) * Math.sqrt(252);
          const hi52 = Math.max(...b.slice(-252).map((x) => x.h));
          const dRv = r1.map((x) => x * x);
          const har = q.harForecast(dRv.slice(-500));
          return (
            <>
              <Stats>
                <Stat label="ATR 14" value={`${fmtN(atr.at(-1) ?? NaN, 1)} pt`} sub={`${fmtPct((atr.at(-1) ?? NaN) / last, 2)} of price`} />
                <Stat label="Today's range pct." value={fmtPct(rng.slice(-500).filter((x) => x <= rng[rng.length - 1]).length / 500, 0)} sub="of the last 500 sessions" />
                <Stat label="Realized vol 20d" value={fmtPct(rv20)} sub="annualized" />
                <Stat label="HAR next-day σ" value={fmtPct(Math.sqrt(Math.max(0, har)), 2)} sub={`≈ ${fmtN(Math.sqrt(Math.max(0, har)) * last, 0)} pt`} />
                <Stat label="Off 52-week high" value={fmtPct(last / hi52 - 1)} tn={last / hi52 - 1} />
                <Stat label="1-day 95% VaR" value={fmtPct(q.quantile(r1.slice(-500), 0.05), 2)} sub={`${fmtN(q.quantile(r1.slice(-500), 0.05) * last, 0)} pt`} />
              </Stats>
              <Card title="Realized volatility, 20-day annualized"><Lines height={170} labels={b.slice(-500).map((x) => fmtD(x.t))} series={[{ values: r1.map((_, i) => (i >= 20 ? q.stdev(r1.slice(i - 20, i)) * Math.sqrt(252) * 100 : null)).slice(-500), color: C.amber, name: "RV %" }]} /></Card>
            </>
          );
        }
        if (tab === 3) {
          if (sec.err) return <Missing text={`Sector closes: ${sec.err}`} />;
          if (!sec.data) return <Loading text="Loading sector ETFs…" />;
          const d = sec.data;
          const ix = d.symbols.indexOf("SPY");
          const rel = d.symbols.map((s, k) => {
            const cs = d.closes[k], bs = d.closes[ix];
            const n = cs.length - 1;
            const r20 = cs[n] / cs[n - 20] / (bs[n] / bs[n - 20]) - 1, r60 = cs[n] / cs[n - 60] / (bs[n] / bs[n - 60]) - 1;
            const r20p = cs[n - 5] / cs[n - 25] / (bs[n - 5] / bs[n - 25]) - 1;
            return { s, r20, r60, mom: r20 - r20p, quad: r60 >= 0 ? (r20 - r20p >= 0 ? "leading" : "weakening") : r20 - r20p >= 0 ? "improving" : "lagging" };
          }).filter((x) => x.s !== "SPY").sort((a, b) => b.r20 - a.r20);
          return (
            <>
              <Card title="20-day performance against SPY"><HBars signed rows={rel.map((x) => ({ label: x.s, value: x.r20 * 100 }))} fmt={(v) => `${fmtS(v)}%`} /></Card>
              <Table head={["ETF", "20d vs SPY", "60d vs SPY", "Momentum", "Quadrant"]} align={["l"]} rows={rel.map((x) => [x.s, fmtS(x.r20 * 100) + "%", fmtS(x.r60 * 100) + "%", fmtS(x.mom * 100) + "%", <span key="q" className={x.quad === "leading" ? "text-[#4fe3f0]" : x.quad === "lagging" ? "text-[#ff5fa8]" : "text-[#f4b740]"}>{x.quad}</span>])} />
              <Note>Rotation quadrants: 60-day relative strength above or below SPY, and whether the 20-day relative move is rising over the last week. Leading → weakening → lagging → improving is the usual clockwise turn.</Note>
            </>
          );
        }
        const r1 = b.slice(1).map((x, i) => ({ t: x.t, r: Math.log(x.c / b[i].c) * 100 }));
        const dows = ["Mon", "Tue", "Wed", "Thu", "Fri"];
        const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
        const byDow = dows.map((_, k) => q.mean(r1.filter((x) => q.et(x.t).dow === k + 1).map((x) => x.r)));
        const byMon = months.map((_, k) => q.mean(r1.filter((x) => new Date(x.t).getUTCMonth() === k).map((x) => x.r)));
        const tom = r1.filter((x) => { const d = new Date(x.t).getUTCDate(); return d <= 3 || d >= 28; }).map((x) => x.r);
        return (
          <>
            <Stats>
              <Stat label="Turn of month" value={`${fmtS(q.mean(tom), 3)}%`} sub="last 3 + first 3 days" />
              <Stat label="Other days" value={`${fmtS(q.mean(r1.filter((x) => { const d = new Date(x.t).getUTCDate(); return d > 3 && d < 28; }).map((x) => x.r)), 3)}%`} />
              <Stat label="Sessions" value={r1.length.toLocaleString()} />
            </Stats>
            <div className="t-cols">
              <Card title="Mean return by weekday (%)"><Columns values={byDow} labels={dows} signed height={140} /></Card>
              <Card title="Mean return by month (%)"><Columns values={byMon} labels={months} signed height={140} /></Card>
            </div>
          </>
        );
      }}
    </BarsGate>
  );
}

/* ================= FRAC ================= */
export function FractalsView({ sym, tab }: VP) {
  const bq = useBars(sym, "5m");
  const [deg, setDeg] = useState(20);
  return (
    <BarsGate q={bq} min={500}>
      {(r) => (
        <>
          <div className="t-row"><span className="text-[12.5px] text-slate-400">Wave</span><Seg small value={deg} options={[[10, "10"], [20, "20"], [40, "40"], [80, "80"], [160, "160"]]} onChange={setDeg} /><span className="t-source">reversal {fmtN(deg / 100, 2)}% ≈ {fmtN((deg / 10000) * r.bars[r.bars.length - 1].c, 1)} pt</span></div>
          {tab === 0 ? <FracChart b={r.bars} deg={deg} /> : tab === 1 ? <FracStats b={r.bars} deg={deg} /> : <FracSpread b={r.bars} />}
        </>
      )}
    </BarsGate>
  );
}
function FracChart({ b, deg }: { b: Bar[]; deg: number }) {
  const w = useMemo(() => q.waves(b, deg), [b, deg]);
  const pp = useMemo(() => q.percentProbable(b.slice(-3000), deg), [b, deg]);
  const rs = q.regimeStrip(b);
  const wc = q.waveCount(w.turns);
  const lastTurn = w.turns[w.turns.length - 1];
  const age = lastTurn ? b.length - 1 - lastTurn.i : 0;
  const odds = w.inProgress ? q.legOdds(w.turns, w.inProgress.kind, age) : NaN;
  return (
    <>
      <div className="t-row">
        <span className={clsx("t-pill", rs.trend === "up" ? "bull" : rs.trend === "down" ? "bear" : "")}>Macro {rs.trend}</span>
        <span className={clsx("t-pill", rs.vol === "squeeze" ? "amber" : rs.vol === "expanding" ? "bear" : "")}>Vol {rs.vol} · {fmtN(rs.ratio)}×</span>
        <span className="t-pill">{wc.hh ? `${wc.hh} higher highs` : wc.ll ? `${wc.ll} lower lows` : "no run"}</span>
        <span className="t-pill">{w.turns.filter((t) => t.open).length} open turns</span>
      </div>
      <Candles
        bars={b}
        height={380}
        initial={240}
        marks={w.turns.map((t) => ({ i: t.i, price: t.price, up: t.kind === "L", color: t.open ? C.amber : undefined }))}
        hlines={[
          ...pp.up.map((x) => ({ price: x.price, label: `${x.q * 100}% up${x.snapped ? " · pile" : ""}`, color: C.bull, dash: !x.snapped })),
          ...pp.down.map((x) => ({ price: x.price, label: `${x.q * 100}% down${x.snapped ? " · pile" : ""}`, color: C.bear, dash: !x.snapped })),
        ]}
      />
      <Stats>
        <Stat label="Leg in progress" value={w.inProgress ? (w.inProgress.kind === "H" ? "up" : "down") : "—"} sub={`${age} bars since the last turn`} />
        <Stat label="Odds it runs this long" value={fmtPct(odds, 0)} sub="share of past legs at least this long" />
        <Stat label="Turns in record" value={w.turns.length} />
      </Stats>
      <Note>Percent probable: five rungs a side; a rung at 80% is the price that 80% of past up (down) legs reached from their pivot, snapped to the nearest pile of turns (solid line) when one is within 1/30 of the range. Amber marks are turns price has not traded back through.</Note>
    </>
  );
}
function FracStats({ b, deg }: { b: Bar[]; deg: number }) {
  const w = useMemo(() => q.waves(b, deg), [b, deg]);
  const legs = (k: "H" | "L") => w.turns.filter((t) => t.kind === k && t.move);
  const rows = (["H", "L"] as const).map((k) => { const l = legs(k); return [k === "H" ? "Up legs" : "Down legs", l.length, fmtN(q.median(l.map((x) => x.agg)), 0), fmtN(q.quantile(l.map((x) => x.agg), 0.8), 0), fmtN(q.median(l.map((x) => Math.abs(x.move))), 1), fmtN(q.quantile(l.map((x) => Math.abs(x.move)), 0.8), 1)]; });
  const ths = [3, 6, 12, 24, 48, 96];
  return (
    <>
      <Table head={["", "Count", "Median bars", "80th bars", "Median pts", "80th pts"]} align={["l"]} rows={rows} />
      <Card title="Survival: share of legs lasting at least N bars">
        <Table head={["Bars", ...ths.map(String)]} align={["l"]} rows={(["H", "L"] as const).map((k) => [k === "H" ? "Up" : "Down", ...ths.map((t) => fmtPct(q.legOdds(w.turns, k, t), 0))])} />
      </Card>
      <Card title="Leg lengths (bars), last 40"><Columns values={w.turns.slice(-40).map((t) => (t.kind === "H" ? t.agg : -t.agg))} signed height={130} /></Card>
    </>
  );
}
function FracSpread({ b }: { b: Bar[] }) {
  const [h, setH] = useState(24);
  const [wl, setWl] = useState(48);
  const c = q.closes(b);
  const last = c[c.length - 1];
  const an = useMemo(() => q.analogs(c.slice(-6000), wl, h, 30), [c, wl, h]);
  if (an.length < 10) return <Missing text="Not enough history for analogs at this window." data={false} />;
  const ends = an.map((a) => a.path[a.path.length - 1]);
  const cn = q.cone(an.map((a) => a.path));
  const step = q.niceStep(Math.max(...ends) - Math.min(...ends), 12);
  const ks = Array.from({ length: 11 }, (_, i) => Math.round(last / step) * step + (i - 5) * step);
  const call = (k: number) => q.mean(ends.map((e) => Math.max(0, last + e - k)));
  const put = (k: number) => q.mean(ends.map((e) => Math.max(0, k - last - e)));
  return (
    <>
      <div className="t-row">
        <span className="text-[12.5px] text-slate-400">Match</span><Seg small value={wl} options={[[24, "2h"], [48, "4h"], [96, "8h"]]} onChange={setWl} />
        <span className="text-[12.5px] text-slate-400">Ahead</span><Seg small value={h} options={[[12, "1h"], [24, "2h"], [48, "4h"], [78, "6.5h"]]} onChange={setH} />
      </div>
      <Card title={`What the ${an.length} closest look-alikes did next (points)`}>
        <Lines height={200} labels={cn.map((_, i) => `+${(i * 5)}m`)} zero bands={[{ lo: cn.map((x) => x[0]), hi: cn.map((x) => x[4]), color: C.blue }, { lo: cn.map((x) => x[1]), hi: cn.map((x) => x[3]), color: C.blue }]} series={[{ values: cn.map((x) => x[2]), color: C.tx, name: "Median" }]} />
      </Card>
      <Table head={["Strike", "From now", "Call fair", "Put fair", "P(above)"]} rows={ks.map((k) => [fmtN(k), fmtS(k - last, 1), fmtN(call(k), 2), fmtN(put(k), 2), fmtPct(ends.filter((e) => last + e > k).length / ends.length, 0)])} />
      <Note>Fair values are the average payoff across the analog paths at the horizon, in index points, with no discounting. A spread&apos;s value is the difference of its two legs. The band is 5–95% and 25–75% of the analog paths.</Note>
    </>
  );
}

/* ================= GRAV ================= */
export function gravity(b: Bar[]) {
  const days = q.byDay(b).slice(-20);
  const all = days.flatMap((d) => d.bars);
  const last = all[all.length - 1].c;
  const p = q.profile(all, Math.max(0.25, Math.round((last / 21000) * 4 * 4) / 4));
  if (!p) return [];
  const piv = q.pivots(all, 6);
  const tol = 3 * (last / 21000) * 2;
  const nodes = q.volumeNodes(p, 14);
  const maxV = Math.max(...nodes.map((n) => n.vol));
  const recent = q.byDay(b).slice(-3).flatMap((d) => d.bars);
  return nodes.map((n) => {
    const stops = piv.filter((x) => Math.abs(x.price - n.price) <= tol).length;
    const crossed = recent.filter((x) => x.o < n.price - tol && x.c > n.price + tol || x.o > n.price + tol && x.c < n.price - tol).length;
    const mass = n.vol / maxV;
    const strength = 0.6 * mass + 0.4 * Math.min(1, stops / 4);
    return { price: n.price, dist: n.price - last, mass, stops, crossed, standing: Math.max(0, 1 - crossed / 3), strength: strength * Math.max(0.25, 1 - crossed / 3), side: n.price > last ? "resistance" : "support" };
  }).sort((a, c) => c.strength - a.strength);
}
export function GravityView({ sym }: VP) {
  const bq = useBars(sym, "5m");
  return (
    <BarsGate q={bq} min={500}>
      {(r) => {
        const g = gravity(r.bars);
        const top = g.slice(0, 8);
        return (
          <>
            <Candles bars={r.bars} height={340} initial={200} hlines={top.map((x) => ({ price: x.price, label: `${x.side} ${fmtPct(x.strength, 0)}`, color: x.side === "support" ? C.bull : C.bear, dash: x.standing < 1 }))} />
            <Table head={["Price", "Dist", "Kind", "Absorbed", "Stops", "Still stands", "Strength"]} rows={top.map((x) => [fmtN(x.price), fmtS(x.dist, 1), x.side, fmtPct(x.mass, 0), x.stops, fmtPct(x.standing, 0), <b key="s" className={x.side === "support" ? "text-[#4fe3f0]" : "text-[#ff5fa8]"}>{fmtPct(x.strength, 0)}</b>])} />
            <Note>Absorbed = traded volume at the price against the heaviest node of 20 sessions; stops = swing turns within a few points; still stands drops by a third for each bar that opened on one side and closed through it in the last three sessions.</Note>
          </>
        );
      }}
    </BarsGate>
  );
}

/* ================= VISN ================= */
type Chain = { spot: number; rows: q.OptRow[] };
export function VisionView({ sym }: VP) {
  const bq = useBars(sym, "5m");
  const opt = useJson<Chain>(`/api/vault/terminal/market?kind=options&u=${sym === "NQ" ? "QQQ" : "SPY"}`, 0, 300_000);
  return (
    <BarsGate q={bq} min={500}>
      {(r) => {
        const b = r.bars, last = b[b.length - 1].c, k = last / 21000;
        const lv: q.Level[] = [...q.dailyLevels(b)];
        for (const x of levelBook(b, sym).candidates.slice(0, 10)) lv.push({ price: x.price, kind: "book", label: `LVLS ${x.grade}`, weight: x.grade === "A+" ? 3 : x.grade === "A" ? 2.5 : x.grade === "B" ? 2 : 1 });
        for (const x of gravity(b).slice(0, 6)) lv.push({ price: x.price, kind: "grav", label: "Gravity", weight: 2 * x.strength + 0.5 });
        if (opt.data) {
          const g = q.gex(opt.data.rows, opt.data.spot);
          const ratio = last / opt.data.spot;
          if (g.callWall) lv.push({ price: g.callWall * ratio, kind: "opt", label: "Call wall", weight: 3 });
          if (g.putWall) lv.push({ price: g.putWall * ratio, kind: "opt", label: "Put wall", weight: 3 });
          if (g.flip) lv.push({ price: g.flip * ratio, kind: "opt", label: "Gamma flip", weight: 2 });
        }
        const conf = q.confluence(lv.filter((l) => Math.abs(l.price - last) <= 300 * k), 8 * k).slice(0, 3);
        const td = q.byDay(b).at(-1)?.bars ?? [];
        return (
          <>
            <Candles bars={b} height={360} initial={Math.max(80, td.length)} bands={conf.map((g, i) => ({ lo: Math.min(...g.members.map((m) => m.price)) - k * 2, hi: Math.max(...g.members.map((m) => m.price)) + k * 2, color: SERIES[i], label: `#${i + 1}` }))} />
            {conf.map((g, i) => {
              const touched = td.some((x) => x.l <= g.price && x.h >= g.price);
              return (
                <Card key={i} title={`#${i + 1} · ${fmtN(g.price)} (${fmtS(g.price - last, 1)} pt)`} right={<span className={clsx("t-pill", touched ? "amber" : "")}>{touched ? "touched today" : Math.abs(g.price - last) <= 10 * k ? "price is near" : "watching"}</span>}>
                  <div className="flex flex-wrap gap-1">{g.members.map((m, j) => <span key={j} className="t-pill">{m.label} {fmtN(m.price)}</span>)}</div>
                  <Note>Stack weight {fmtN(g.weight, 1)} from {g.members.length} sources.</Note>
                </Card>
              );
            })}
            <Source>Stacks every level on the desk within 8 pt (NQ-scaled): reference prices, the LVLS book, Gravity{opt.data ? " and the options walls" : "; link Tradier to add options walls"}.</Source>
          </>
        );
      }}
    </BarsGate>
  );
}

/* ================= SCRP ================= */
type ScriptItem = { code: string };
export function ScriptsView({ sym, tab, setTab }: VP) {
  const [code, setCode] = useState(EXAMPLES[0].code);
  const [name, setName] = useState(EXAMPLES[0].name);
  const [id, setId] = useState<number | undefined>(undefined);
  const [shared, setShared] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const it = useItems<ScriptItem>("script");
  const bq = useBars(sym, "5m");
  const res = useMemo(() => (bq.data ? runScript(code, bq.data.bars) : null), [code, bq.data]);
  const load = (n: string, c: string, i?: number) => { setName(n); setCode(c); setId(i); setTab(0); };
  if (tab === 3) return <Table head={["Function", "What it does"]} align={["l", "l"]} rows={[...Object.entries(FUNCS).map(([k, v]) => [<b key={k} className="font-mono">{k}</b>, v]), ["Series", "open, high, low, close, volume, hl2, hlc3"], ["Operators", "+ − × ÷, comparisons, and, or, not; one statement per line; // comments"]]} />;
  if (tab === 1 || tab === 2) {
    const list = (it.items ?? []).filter((x) => (tab === 1 ? x.mine : !x.mine));
    return (
      <>
        {tab === 2 && <Card title="Examples"><div className="flex flex-wrap gap-1">{EXAMPLES.map((e) => <button key={e.name} className="t-pill" onClick={() => load(e.name, e.code)}>{e.name}</button>)}</div></Card>}
        {!it.items ? <Loading /> : !list.length ? <Note>{tab === 1 ? "You have no saved scripts yet." : "Nobody has shared a script yet."}</Note> : (
          <Table head={["Name", tab === 1 ? "Shared" : "Author", "Updated", ""]} align={["l", "l"]} rows={list.map((x) => [x.name, tab === 1 ? (x.shared ? "yes" : "no") : x.author, fmtD(Date.parse(x.updated_at)), <span key="a" className="flex justify-end gap-1"><button className="t-btn" onClick={() => load(x.name, x.data.code, x.mine ? x.id : undefined)}>Open</button>{x.mine && <button className="t-btn bad" onClick={() => it.remove(x.id)}>Delete</button>}</span>])} />
        )}
      </>
    );
  }
  return (
    <>
      <textarea className="t-area" value={code} onChange={(e) => setCode(e.target.value)} spellCheck={false} aria-label="Script" />
      <div className="t-row">
        <input className="t-input !w-48" value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" />
        <label className="flex items-center gap-1.5 text-[12.5px] text-slate-400"><input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} /> share with the desk</label>
        <button className="t-btn pri" onClick={async () => { try { const nid = await it.save(name, { code }, { id, shared }); setId(nid); setMsg("Saved."); } catch (e) { setMsg((e as Error).message); } }}>Save</button>
        <button className="t-btn" onClick={() => { setId(undefined); setMsg("Will save as a new script."); }}>Save as new</button>
        {msg && <span className="text-[12px] text-slate-400">{msg}</span>}
      </div>
      {res?.error ? <Missing text={res.error} data={false} /> : null}
      {bq.data && res && !res.error && (
        <>
          <Candles bars={bq.data.bars} height={320} lines={res.plots.filter((p) => p.overlay).map((p, i) => ({ values: p.values, name: p.name, color: SERIES[i % SERIES.length] }))} hlines={res.hlines.map((h) => ({ price: h.price, label: h.name, color: C.violet }))} marks={res.alerts.flatMap((a) => a.at.map((i) => ({ i, price: bq.data!.bars[i].l, up: true, color: C.violet })))} pane={res.plots.find((p) => !p.overlay) ? { values: res.plots.find((p) => !p.overlay)!.values, kind: "line", name: res.plots.find((p) => !p.overlay)!.name } : undefined} />
          <Source>{res.plots.length} plots · {res.alerts.reduce((s, a) => s + a.at.length, 0)} alerts · {fmtN(res.ms, 1)} ms · scripts run in your browser with no access to anything but the bars</Source>
        </>
      )}
    </>
  );
}

/* ================= RSCH ================= */
type Ds = { id: number; name: string; symbol?: string; timeframe?: string; rows?: number; created_at: string };
type NoteItem = { text: string };
export function ResearchView({ sym, tab }: VP) {
  const { src, setSrc } = useDesk();
  const ds = useJson<{ items: Ds[] }>(tab === 0 ? "/api/vault/r/datasets?limit=50" : null);
  const notes = useItems<NoteItem>("note");
  const [txt, setTxt] = useState("");
  const [title, setTitle] = useState("");
  const bq = useBars(sym, "5m");
  if (tab === 0) {
    if (ds.err) return <Missing text={ds.err} data={false} />;
    if (!ds.data) return <Loading />;
    return (
      <>
        <Note>Any OHLCV dataset in your vault can feed every function as the bars source, in place of the market feed (London Strategic Edge when linked in DATA, else Yahoo). Upload datasets in the vault&apos;s Datasets section.</Note>
        <Table head={["Dataset", "Symbol", "Timeframe", "Added", ""]} align={["l"]} rows={[
          ["Market feed (LSE when linked, else Yahoo)", "NQ / ES", "1m–1d", "—", <button key="y" className={clsx("t-btn", src === "yahoo" && "pri")} onClick={() => setSrc("yahoo")}>{src === "yahoo" ? "In use" : "Use"}</button>],
          ...ds.data.items.map((d) => { const v = `ds:${d.id}:${d.symbol ?? ""}`; return [d.name, d.symbol ?? "—", d.timeframe ?? "—", fmtD(Date.parse(d.created_at)), <button key={d.id} className={clsx("t-btn", src === v && "pri")} onClick={() => setSrc(v)}>{src === v ? "In use" : "Use as bars"}</button>]; }),
        ]} />
      </>
    );
  }
  if (tab === 2) {
    return (
      <>
        <Card title="New note">
          <div className="grid gap-2">
            <input className="t-input" placeholder="Title" value={title} onChange={(e) => setTitle(e.target.value)} />
            <textarea className="t-area !min-h-[120px] !font-sans" value={txt} onChange={(e) => setTxt(e.target.value)} placeholder="What you found, and how to check it again" />
            <div className="t-row"><button className="t-btn pri" disabled={!txt.trim()} onClick={async () => { await notes.save(title || txt.slice(0, 40), { text: txt }); setTxt(""); setTitle(""); }}>Save note</button></div>
          </div>
        </Card>
        {(notes.items ?? []).map((n) => (
          <Card key={n.id} title={n.name} right={<>{!n.mine && <span className="t-pill">{n.author}</span>}<span className="t-source">{fmtD(Date.parse(n.updated_at))}</span>{n.mine && <button className="t-btn bad" onClick={() => notes.remove(n.id)}>Delete</button>}</>}>
            <p className="text-[13px] leading-relaxed whitespace-pre-wrap text-slate-300">{n.data.text}</p>
          </Card>
        ))}
      </>
    );
  }
  return <BarsGate q={bq} min={300}>{(r) => <Workbench r={r} />}</BarsGate>;
}
function Workbench({ r }: { r: BarsRes }) {
  const b = r.bars;
  const rr = q.logret(q.closes(b)).map((x) => x * 1e4);
  const hg = (() => { const lo = q.quantile(rr, 0.005), hi = q.quantile(rr, 0.995); const n = 30, w = (hi - lo) / n || 1; const c = new Array(n).fill(0); for (const x of rr) if (x >= lo && x <= hi) c[Math.min(n - 1, Math.floor((x - lo) / w))]++; return c.map((v, i) => ({ v, x: lo + (i + 0.5) * w })); })();
  const hours = Array.from({ length: 24 }, (_, h) => (h + 18) % 24);
  const dows = [1, 2, 3, 4, 5];
  const heat = hours.map((h) => dows.map((d) => { const xs = rr.filter((_, i) => { const e = q.et(b[i + 1].t); return Math.floor(e.min / 60) === h && e.dow === d; }); return xs.length > 5 ? q.stdev(xs) : null; }));
  const ac = Array.from({ length: 12 }, (_, k) => q.corr(rr.slice(0, -(k + 1)), rr.slice(k + 1)));
  return (
    <>
      <Stats>
        <Stat label="Bars" value={b.length.toLocaleString()} sub={r.source} />
        <Stat label="Mean (bp/bar)" value={fmtN(q.mean(rr), 3)} />
        <Stat label="σ (bp/bar)" value={fmtN(q.stdev(rr), 2)} />
        <Stat label="Skew" value={fmtN(q.skew(rr))} />
        <Stat label="Excess kurtosis" value={fmtN(q.kurt(rr))} />
      </Stats>
      <div className="t-cols">
        <Card title="Return distribution (bp)"><Columns values={hg.map((x) => x.v)} labels={hg.map((x) => fmtN(x.x, 0))} height={140} /></Card>
        <Card title="Autocorrelation by lag"><Columns values={ac} labels={ac.map((_, k) => String(k + 1))} signed height={140} /></Card>
      </div>
      <Card title="Volatility by hour (ET) and weekday, bp per bar"><Heat rows={hours.map((h) => `${h}:00`)} cols={["Mon", "Tue", "Wed", "Thu", "Fri"]} values={heat} fmt={(v) => fmtN(v, 1)} /></Card>
      <div className="t-row"><button className="t-btn" onClick={() => downloadText(`bars-${r.symbol}.csv`, ["t,o,h,l,c,v", ...b.map((x) => [new Date(x.t).toISOString(), x.o, x.h, x.l, x.c, x.v].join(","))].join("\n"), "text/csv")}>Export these bars (CSV)</button></div>
    </>
  );
}

/* ================= ALPH ================= */
function invNorm(p: number): number {
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const pl = 0.02425;
  if (p < pl) { const qq = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * qq + c[1]) * qq + c[2]) * qq + c[3]) * qq + c[4]) * qq + c[5]) / ((((d[0] * qq + d[1]) * qq + d[2]) * qq + d[3]) * qq + 1); }
  if (p > 1 - pl) return -invNorm(1 - p);
  const qq = p - 0.5, r = qq * qq;
  return ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * qq) / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}
/** Deflated Sharpe ratio (Bailey & López de Prado): chance the true Sharpe beats the best of `trials` lucky ones. */
export function deflatedSharpe(rets: number[], trials: number) {
  const n = rets.length;
  if (n < 3) return NaN;
  const sr = q.mean(rets) / (q.stdev(rets) || 1);
  const g3 = q.skew(rets), g4 = q.kurt(rets) + 3;
  const em = 0.5772156649;
  const N = Math.max(2, trials);
  const sr0 = Math.sqrt(1 / (n - 1)) * ((1 - em) * invNorm(1 - 1 / N) + em * invNorm(1 - 1 / (N * Math.E)));
  const den = Math.sqrt(Math.max(1e-12, 1 - g3 * sr + ((g4 - 1) / 4) * sr * sr));
  return q.normCdf(((sr - sr0) * Math.sqrt(n - 1)) / den);
}
export function alphaVerdict(nOos: number, dsr: number, p: number) {
  if (nOos < 20) return "too few to grade";
  if (dsr < 0.5) return "the search alone could explain this";
  if (p > 0.2) return "random entries reach the same average";
  if (dsr > 0.9 && p < 0.05) return "it beats its own control and survives the deflation";
  return "ahead of the control, but not by enough to lean on";
}
type AlphaItem = { features: string[]; hold: number; act: number; verdict: string; sym: string };
export function AlphaView({ sym, tab }: VP) {
  const bq = useBars(sym, "5m");
  const [feats, setFeats] = useState<string[]>(["ret3", "vwapd", "cvds", "volz", "pos", "hsin", "hcos"]);
  const [hold, setHold] = useState(6);
  const [act, setAct] = useState(0.58);
  const [cost, setCost] = useState(0.5);
  const [trials, setTrials] = useState(0);
  const [res, setRes] = useState<null | ReturnType<typeof buildAlpha>>(null);
  const [busy, setBusy] = useState(false);
  const saved = useItems<AlphaItem>("alpha");
  return (
    <BarsGate q={bq} min={1500}>
      {(r) => {
        if (tab === 1) return <Copilot r={r} feats={feats} hold={hold} act={act} verdict={res?.verdict ?? null} saved={saved} sym={sym} />;
        const run = () => { setBusy(true); setTimeout(() => { setTrials((t) => t + 1); setRes(buildAlpha(r.bars, feats, hold, act, cost, trials + 1)); setBusy(false); }, 20); };
        return (
          <>
            <Card title="Features">
              {[...new Set(FEATURES.map((f) => f.group))].map((g) => (
                <div key={g} className="mb-1.5 flex flex-wrap items-center gap-1"><span className="t-kick w-20">{g}</span>
                  {FEATURES.filter((f) => f.group === g).map((f) => <button key={f.id} className={clsx("t-pill", feats.includes(f.id) && "bull")} onClick={() => setFeats(feats.includes(f.id) ? feats.filter((x) => x !== f.id) : [...feats, f.id])}>{f.name}</button>)}
                </div>
              ))}
              <div className="t-row mt-2 text-[12.5px] text-slate-400">
                hold <input className="t-input !w-16" inputMode="numeric" value={hold} onChange={(e) => setHold(Math.max(1, Number(e.target.value) || 6))} /> bars · act above <input className="t-input !w-20" inputMode="decimal" value={act} onChange={(e) => setAct(Number(e.target.value) || 0.58)} /> · cost <input className="t-input !w-16" inputMode="decimal" value={cost} onChange={(e) => setCost(Number(e.target.value) || 0)} /> pt
                <button className="t-btn pri" disabled={busy || !feats.length} onClick={run}>{busy ? "Grading…" : "Build and grade"}</button>
              </div>
              <Note>Six time blocks: the model learns on the first four (blocked cross-validation, 12-bar embargo) and is graded only on the last two, which it never saw. Every build you run counts as a trial in the deflation.</Note>
            </Card>
            {res && <AlphaResult res={res} trials={trials} />}
          </>
        );
      }}
    </BarsGate>
  );
}
function buildAlpha(b0: Bar[], feats: string[], hold: number, act: number, cost: number, trials: number) {
  const b = b0.slice(-6000);
  const ctx = context(b);
  const F = FEATURES.filter((f) => feats.includes(f.id));
  const idx: number[] = [], X: number[][] = [], y: number[] = [], fw: number[] = [];
  for (let i = 30; i < b.length - hold; i++) { idx.push(i); X.push(F.map((f) => f.f(b, i, ctx))); const m = b[i + hold].c - b[i].c; fw.push(m); y.push(m > 0 ? 1 : 0); }
  const n = X.length, size = Math.floor(n / 6), cut = size * 4, emb = 12;
  const cv = q.blockedCv(X.slice(0, cut), y.slice(0, cut), 4, emb);
  const m = q.logistic(X.slice(0, cut - emb), y.slice(0, cut - emb));
  const trades: { k: number; dir: number; pts: number }[] = [];
  for (let k = cut + emb; k < n; k++) {
    const p = m.predict(X[k]);
    const dir = p > act ? 1 : p < 1 - act ? -1 : 0;
    if (!dir) continue;
    if (trades.length && k - trades[trades.length - 1].k < hold) continue;
    trades.push({ k, dir, pts: dir * fw[k] - cost });
  }
  const avg = q.mean(trades.map((t) => t.pts));
  const rnd = q.rng(7), oosIdx = Array.from({ length: n - cut - emb }, (_, j) => cut + emb + j);
  const longShare = trades.filter((t) => t.dir > 0).length / (trades.length || 1);
  let beat = 0;
  const sims = 1000;
  for (let s = 0; s < sims; s++) {
    let tot = 0;
    for (let t = 0; t < trades.length; t++) { const k = oosIdx[Math.floor(rnd() * oosIdx.length)]; const dir = rnd() < longShare ? 1 : -1; tot += dir * fw[k] - cost; }
    if (trades.length && tot / trades.length >= avg) beat++;
  }
  const p = trades.length ? beat / sims : NaN;
  const dsr = deflatedSharpe(trades.map((t) => t.pts), trials);
  const oosAuc = q.auc(oosIdx.map((k) => m.predict(X[k])), oosIdx.map((k) => y[k]));
  let c = 0;
  return {
    folds: cv.folds, oosAuc, trades, avg, p, dsr, verdict: alphaVerdict(trades.length, dsr, p),
    eq: trades.map((t) => (c += t.pts)), coefs: F.map((f, j) => ({ id: f.id, name: f.name, w: m.w[j + 1] })), from: b[idx[cut + emb]]?.t, to: b[idx[n - 1]]?.t,
  };
}
function AlphaResult({ res, trials }: { res: ReturnType<typeof buildAlpha>; trials: number }) {
  const good = res.verdict.startsWith("it beats");
  return (
    <>
      <Card title="Verdict"><b className={clsx("text-[17px]", good ? "text-[#41d17d]" : "text-[#f4b740]")}>{res.verdict}</b></Card>
      <Stats>
        <Stat label="Out-of-sample trades" value={res.trades.length} sub={res.from ? `${fmtD(res.from)} – ${fmtD(res.to!)}` : ""} />
        <Stat label="Avg pts after cost" value={fmtS(res.avg)} tn={res.avg} />
        <Stat label="Hit rate" value={fmtPct(res.trades.filter((t) => t.pts > 0).length / (res.trades.length || 1), 0)} />
        <Stat label="Control p" value={fmtN(res.p, 3)} sub="random entries as good or better" />
        <Stat label="Deflated Sharpe" value={fmtPct(res.dsr, 0)} sub={`${trials} trial${trials > 1 ? "s" : ""} counted`} />
        <Stat label="AUC held out" value={fmtN(res.oosAuc, 3)} sub={`CV ${res.folds.map((f) => fmtN(f.auc, 2)).join(" / ")}`} />
      </Stats>
      {res.eq.length > 1 && <Card title="Held-out equity (points)"><Lines height={170} zero series={[{ values: res.eq, color: res.avg > 0 ? C.bull : C.bear, name: "Points" }]} /></Card>}
      <Card title="What the model leans on (standardized weights)"><HBars signed rows={res.coefs.map((c) => ({ label: c.name, value: c.w }))} fmt={(v) => fmtS(v)} /></Card>
    </>
  );
}
function Copilot({ r, feats, hold, act, verdict, saved, sym }: { r: BarsRes; feats: string[]; hold: number; act: number; verdict: string | null; saved: ReturnType<typeof useItems<AlphaItem>>; sym: string }) {
  const out = useMemo(() => {
    const b = r.bars.slice(-6000), ctx = context(b), F = FEATURES.filter((f) => feats.includes(f.id));
    if (!F.length) return null;
    const X: number[][] = [], y: number[] = [];
    for (let i = 30; i < b.length - hold; i++) { X.push(F.map((f) => f.f(b, i, ctx))); y.push(b[i + hold].c > b[i].c ? 1 : 0); }
    const m = q.logistic(X, y);
    const series = b.slice(-120).map((_, j) => { const i = b.length - 120 + j; return m.predict(F.map((f) => f.f(b, i, ctx))); });
    return { p: series[series.length - 1], series, b: b.slice(-120) };
  }, [r.bars, feats, hold]);
  if (!out) return <Missing text="Pick features under Build first." data={false} />;
  const lean = out.p > act ? "long" : out.p < 1 - act ? "short" : "stand aside";
  return (
    <>
      <Stats>
        <Stat label="Model reads" value={lean} sub={`p(up in ${hold} bars) = ${fmtN(out.p, 3)}`} tn={lean === "long" ? 1 : lean === "short" ? -1 : 0} />
        <Stat label="Its grade" value={verdict ?? "not graded yet"} sub="from Build" />
      </Stats>
      <Card title="p(up) over the last 120 bars"><Lines height={160} hlines={[{ v: act, color: C.bull }, { v: 1 - act, color: C.bear }]} labels={out.b.map((x) => fmtT(x.t))} series={[{ values: out.series, color: C.amber, name: "p(up)" }]} /></Card>
      <div className="t-row"><button className="t-btn" onClick={() => saved.save(`${sym} ${feats.length}-feature model`, { features: feats, hold, act, verdict: verdict ?? "ungraded", sym })}>Save this model</button>
        {(saved.items ?? []).slice(0, 6).map((x) => <span key={x.id} className="t-pill">{x.name} · {x.data.verdict}</span>)}</div>
      <Note>The copilot refits on all the bars and reads the latest one. Treat it with the grade from Build: a model that does not beat its control is noise, however confident it looks.</Note>
    </>
  );
}
