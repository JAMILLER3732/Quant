"use client";

// Tape functions: OFLW, FLOW, INST and AGNT. Morphe reads a one-second tape;
// here the same measures are estimated from 1- and 5-minute bars, with each
// bar's volume split into buying and selling by bulk volume classification.

import { useMemo, useState } from "react";
import * as q from "@/lib/terminal/quant";
import type { Bar } from "@/lib/terminal/quant";
import {
  BarsGate, C, Candles, Card, Columns, HBars, Heat, Lines, Loading, Meter, Note, Seg, Source, Stat, Stats, Table,
  fmtD, fmtN, fmtPct, fmtS, fmtT, tone, useBars, useDays, type BarsRes, type VP,
} from "../kit";
import { Tpo } from "./trade";
import { sessionVwap } from "./shared";

/* ================= OFLW ================= */
export function OrderflowView({ sym, tab }: VP) {
  const bq = useBars(sym, tab === 3 ? "1m" : "5m");
  return <BarsGate q={bq} min={100}>{(r) => (tab === 0 ? <SessionProfiles r={r} /> : tab === 1 ? <Delta r={r} /> : tab === 2 ? <Tpo r={r} /> : <TapeSpeed r={r} />)}</BarsGate>;
}
function SessionProfiles({ r }: { r: BarsRes }) {
  const { days, today } = useDays(r.bars);
  const prof = useMemo(() => q.profile(today), [today]);
  const rows = days.slice(-10).map((d) => ({ d, p: q.profile(d.bars) })).reverse();
  return (
    <>
      <Candles bars={r.bars} height={340} initial={Math.max(60, today.length)} profile={prof ?? undefined} lines={[{ values: sessionVwap(r.bars), color: C.blue, name: "VWAP" }]} shade={(t) => (q.isRth(t) ? null : "rgba(255,255,255,0.025)")} />
      <Card title="Value by session (migration)">
        <Table
          head={["Session", "POC", "VAH", "VAL", "Range", "Value vs prior"]}
          align={["l"]}
          rows={rows.map(({ d, p }, i) => {
            const prev = rows[i + 1]?.p;
            const mig = !p || !prev ? "—" : p.val > prev.vah ? "higher" : p.vah < prev.val ? "lower" : p.poc > prev.poc ? "overlap, up" : p.poc < prev.poc ? "overlap, down" : "unchanged";
            return [d.day, fmtN(p?.poc), fmtN(p?.vah), fmtN(p?.val), fmtN(Math.max(...d.bars.map((x) => x.h)) - Math.min(...d.bars.map((x) => x.l)), 1), mig];
          })}
        />
      </Card>
    </>
  );
}
function Delta({ r }: { r: BarsRes }) {
  const { today } = useDays(r.bars);
  const b = today.length > 20 ? today : r.bars.slice(-150);
  const bb = useMemo(() => q.bulkBuy(b), [b]);
  const cv = useMemo(() => q.cvd(b), [b]);
  const byPrice = useMemo(() => {
    const p = q.profile(b);
    if (!p) return [];
    const d = new Array(p.prices.length).fill(0);
    b.forEach((x, i) => { d[Math.min(d.length - 1, Math.max(0, Math.floor((x.c - p.lo) / p.step)))] += bb[i].delta; });
    return p.prices.map((pr, i) => ({ label: fmtN(pr), value: d[i] })).reverse();
  }, [b, bb]);
  const hiI = b.reduce((m, x, i) => (x.h > b[m].h ? i : m), 0);
  const prevHi = Math.max(...b.slice(0, Math.max(1, hiI - 5)).map((x) => x.h));
  const cvdAtHi = cv[hiI], cvdPrevMax = Math.max(...cv.slice(0, Math.max(1, hiI - 5)));
  const div = b[hiI].h > prevHi && cvdAtHi < cvdPrevMax;
  const tot = q.sum(bb.map((x) => x.delta)), vol = q.sum(b.map((x) => x.v));
  return (
    <>
      <Stats>
        <Stat label="Session delta" value={Math.round(tot).toLocaleString()} tn={tot} sub={`${fmtPct(tot / (vol || 1))} of volume`} />
        <Stat label="Last 6 bars" value={Math.round(q.sum(bb.slice(-6).map((x) => x.delta))).toLocaleString()} tn={q.sum(bb.slice(-6).map((x) => x.delta))} />
        <Stat label="Imbalance (OFI)" value={fmtS(q.ofi(b, 12))} tn={q.ofi(b, 12)} sub="last 12 bars, −1 to +1" />
        <Stat label="High vs CVD" value={div ? "diverging" : "confirming"} sub={div ? "new high without new CVD high" : "CVD made the high too"} />
      </Stats>
      <Candles bars={b} height={320} initial={b.length} pane={{ values: cv, kind: "line", name: "CVD", color: C.amber }} />
      <div className="t-cols">
        <Card title="Delta per bar"><Columns values={bb.map((x) => x.delta)} signed height={130} /></Card>
        <Card title="Delta at price"><HBars rows={byPrice} signed fmt={(v) => (v / 1000).toFixed(1) + "k"} /></Card>
      </div>
      <Note>Buying and selling are estimated by bulk volume classification: each bar&apos;s volume is split by how large its move was against recent moves. A tick feed would classify each trade at the bid or ask; this is the bar-based estimate.</Note>
    </>
  );
}
function TapeSpeed({ r }: { r: BarsRes }) {
  const b = r.bars;
  const med = useMemo(() => {
    const m = new Map<number, number[]>();
    for (const x of b) { const k = q.et(x.t).min; (m.get(k) ?? m.set(k, []).get(k)!).push(x.v); }
    return new Map([...m.entries()].map(([k, v]) => [k, q.median(v)]));
  }, [b]);
  const bb = useMemo(() => q.bulkBuy(b), [b]);
  const last = b.slice(-40).map((x, i) => {
    const k = b.length - 40 + i;
    const sp = x.v / (med.get(q.et(x.t).min) || 1);
    return { x, sp, d: bb[k].delta };
  });
  const speed = last.map((z) => z.sp);
  return (
    <>
      <Stats>
        <Stat label="Tape speed now" value={`${fmtN(speed.at(-1), 1)}×`} sub="volume vs the usual for this minute" />
        <Stat label="Last 15 min" value={`${fmtN(q.mean(speed.slice(-15)), 1)}×`} />
        <Stat label="Fast minutes" value={speed.filter((s) => s >= 3).length} sub="≥ 3× usual, last 40" />
      </Stats>
      <Card title="Speed by minute"><Columns values={speed} labels={last.map((z) => fmtT(z.x.t))} height={130} color={C.amber} hl={speed.length - 1} /></Card>
      <Table
        head={["Time", "Close", "Volume", "Delta", "Speed"]}
        rows={last.slice().reverse().slice(0, 25).map((z) => [fmtT(z.x.t), fmtN(z.x.c), z.x.v.toLocaleString(), <span key="d" className={tone(z.d)}>{Math.round(z.d).toLocaleString()}</span>, <b key="s" className={z.sp >= 3 ? "text-[#f4b740]" : ""}>{fmtN(z.sp, 1)}×</b>])}
      />
      <Source>{r.source} 1-minute bars. The usual volume is the median for the same minute of the day across the bars loaded.</Source>
    </>
  );
}

/* ================= FLOW ================= */
/** Morphe's tape-physics read, on bars: Hawkes intensities of buying and selling, Kyle λ, VPIN and a drift score. */
export function tapePhysics(b: Bar[]) {
  const bb = q.bulkBuy(b);
  const decay = Math.exp(-1 / 20); // Morphe: β = 1/20 s; here per bar, so the memory is 20 bars
  let lb = 0, ls = 0;
  const tilt: number[] = [];
  for (const x of bb) {
    lb = lb * decay + x.buy / 20;
    ls = ls * decay + x.sell / 20;
    tilt.push(lb + ls ? (100 * (lb - ls)) / (lb + ls) : 0);
  }
  const r = q.logret(q.closes(b));
  const last = b[b.length - 1];
  const vw = sessionVwap(b);
  const sd = q.stdev(q.diff(q.closes(b.slice(-120)))) || 1;
  const comp = {
    hawkes: tilt[tilt.length - 1] / 100,
    skew: Math.max(-1, Math.min(1, q.skew(r.slice(-60)) / 2)),
    micro: last.h > last.l ? (last.c - (last.h + last.l) / 2) / ((last.h - last.l) / 2) : 0,
    path: Math.tanh((last.c - b[Math.max(0, b.length - 16)].c) / (sd * 4)),
    vwap: Math.tanh((last.c - (vw[vw.length - 1] ?? last.c)) / (sd * 6)),
  };
  const drift = 0.35 * comp.hawkes + 0.25 * comp.skew + 0.15 * comp.micro + 0.15 * comp.path + 0.1 * comp.vwap;
  return { tilt, comp, drift, kyle: q.kyleLambda(b.slice(-120)) * 100, vpin: q.vpin(b, 50), cvd: q.cvd(b) };
}
export function FlowView({ sym, tab }: VP) {
  const bq = useBars(sym, "1m");
  return <BarsGate q={bq} min={200}>{(r) => (tab === 0 ? <Physics r={r} /> : <LiquidityMap r={r} />)}</BarsGate>;
}
function Physics({ r }: { r: BarsRes }) {
  const b = r.bars.slice(-1500);
  const p = useMemo(() => tapePhysics(b), [b]);
  const t = p.tilt[p.tilt.length - 1];
  const read = t > 15 ? "buyers pressing" : t < -15 ? "sellers pressing" : "balanced";
  const dr = p.drift > 0.15 ? "buyers leaning" : p.drift < -0.15 ? "sellers leaning" : "no lean";
  const n = 240;
  return (
    <>
      <Stats>
        <Stat label="Tilt" value={fmtS(t, 0)} tn={t} sub={read} />
        <Stat label="Drift score" value={fmtS(p.drift)} tn={p.drift} sub={dr} />
        <Stat label="Kyle λ ×100" value={fmtN(p.kyle, 3)} sub="pts per 1k signed, 120 bars" />
        <Stat label="VPIN" value={fmtN(p.vpin.now, 2)} sub="50 buckets" />
      </Stats>
      <Card title="Drift score"><Meter value={p.drift} min={-1} max={1} labels={["Sellers", "Buyers"]} />
        <div className="mt-2"><HBars signed max={1} fmt={(v) => fmtS(v)} rows={[
          { label: "Hawkes imbalance ×0.35", value: p.comp.hawkes }, { label: "Return skew ×0.25", value: p.comp.skew }, { label: "Micro-price ×0.15", value: p.comp.micro }, { label: "Path ×0.15", value: p.comp.path }, { label: "VWAP distance ×0.10", value: p.comp.vwap },
        ]} /></div>
      </Card>
      <Card title="Price, tilt and CVD (last 4 hours)">
        <Lines height={150} labels={b.slice(-n).map((x) => fmtT(x.t))} series={[{ values: b.slice(-n).map((x) => x.c), color: C.tx, name: "Price" }]} />
        <Lines height={120} labels={b.slice(-n).map((x) => fmtT(x.t))} zero hlines={[{ v: 15, color: C.bull }, { v: -15, color: C.bear }]} series={[{ values: p.tilt.slice(-n), color: C.amber, name: "Tilt" }]} />
        <Lines height={110} labels={b.slice(-n).map((x) => fmtT(x.t))} series={[{ values: p.cvd.slice(-n), color: C.blue, name: "CVD" }]} />
      </Card>
      <Note>Morphe&apos;s rules: λ ← λ·e^(−1/20) + volume/20 for each side, tilt = 100 × (λbuy − λsell) ÷ (λbuy + λsell), pressing beyond ±15; drift weights 0.35 / 0.25 / 0.15 / 0.15 / 0.10, leaning beyond ±0.15. Morphe steps each second; here each 1-minute bar is a step.</Note>
    </>
  );
}
function LiquidityMap({ r }: { r: BarsRes }) {
  const [win, setWin] = useState(120);
  const b = r.bars.slice(-win);
  const cols = 12, per = Math.ceil(b.length / cols);
  const p = q.profile(b, q.niceStep(Math.max(...b.map((x) => x.h)) - Math.min(...b.map((x) => x.l)), 24));
  if (!p) return <Loading />;
  const vals = p.prices.map(() => new Array(cols).fill(0));
  b.forEach((x, k) => {
    const c = Math.min(cols - 1, Math.floor(k / per));
    const a = Math.max(0, Math.floor((x.l - p.lo) / p.step)), z = Math.min(p.prices.length - 1, Math.floor((x.h - p.lo) / p.step));
    for (let i = a; i <= z; i++) vals[i][c] += x.v / (z - a + 1);
  });
  return (
    <>
      <div className="t-row"><Seg small value={win} options={[[60, "1h"], [120, "2h"], [240, "4h"], [390, "6.5h"]]} onChange={setWin} /></div>
      <Card title="Volume traded at each price, over time">
        <Heat rows={p.prices.map((x) => fmtN(x)).reverse()} cols={Array.from({ length: cols }, (_, c) => fmtT(b[Math.min(b.length - 1, c * per)].t))} values={vals.slice().reverse().map((row) => row.map((v) => (v ? v : null)))} fmt={(v) => (v >= 1000 ? (v / 1000).toFixed(1) + "k" : Math.round(v).toString())} />
      </Card>
      <Note>Morphe&apos;s liquidity map draws resting bids and offers from the book. Without a depth feed this shows where volume actually traded, by time and price: the prices that kept absorbing size stand out as bright rows.</Note>
    </>
  );
}

/* ================= INST ================= */
export function InstitutionalView({ sym, tab }: VP) {
  const bq = useBars(sym, "5m");
  const other = useBars(sym === "NQ" ? "ES" : "NQ", "5m");
  return (
    <BarsGate q={bq} min={300}>
      {(r) => {
        switch (tab) {
          case 0: return <InstChart r={r} />;
          case 1: return <Execution r={r} />;
          case 2: return <ChangePoints r={r} />;
          case 3: return <Reflexivity r={r} />;
          case 4: return <Impact r={r} />;
          case 5: return <Intrinsic r={r} />;
          case 6: return <PathModels r={r} />;
          default: return other.data ? <LeadLag a={r} b={other.data} /> : <Loading text="Loading the other index…" />;
        }
      }}
    </BarsGate>
  );
}
function InstChart({ r }: { r: BarsRes }) {
  const b = r.bars;
  const rr = useMemo(() => q.logret(q.closes(b)), [b]);
  const j = useMemo(() => q.jumps(rr), [rr]);
  const cs = useMemo(() => q.cusum(rr.slice(-1500)), [rr]);
  const off = rr.length - Math.min(1500, rr.length);
  return (
    <>
      <Candles bars={b} height={360} lines={[{ values: sessionVwap(b), color: C.blue, name: "VWAP" }]}
        marks={[...j.map((i) => ({ i: i + 1, price: rr[i] > 0 ? b[i + 1].l : b[i + 1].h, up: rr[i] > 0, color: C.amber })), ...cs.alarms.map((a) => ({ i: a.i + off + 1, price: a.side === "up" ? b[a.i + off + 1].l : b[a.i + off + 1].h, up: a.side === "up", color: C.violet }))]} />
      <Note>Amber marks: jumps (Lee–Mykland, move above 4× local bipower volatility). Violet marks: CUSUM change points in the mean return.</Note>
    </>
  );
}
function Execution({ r }: { r: BarsRes }) {
  const { days, rthDay: today } = useDays(r.bars);
  const curve = useMemo(() => {
    const slots = Array.from({ length: 13 }, (_, i) => 570 + i * 30);
    const shares = slots.map(() => [] as number[]);
    for (const d of days.slice(-20, -1)) {
      const rth = d.bars.filter((x) => q.isRth(x.t));
      const tot = q.sum(rth.map((x) => x.v));
      if (!tot) continue;
      slots.forEach((s, k) => shares[k].push(q.sum(rth.filter((x) => q.et(x.t).min >= s && q.et(x.t).min < s + 30).map((x) => x.v)) / tot));
    }
    return slots.map((s, k) => ({ s, share: q.median(shares[k]) }));
  }, [days]);
  const rth = today.filter((x) => q.isRth(x.t));
  const done = q.sum(rth.map((x) => x.v));
  const m = rth.length ? q.et(rth[rth.length - 1].t).min : 570;
  const expDone = q.sum(curve.filter((c) => c.s + 30 <= m).map((c) => c.share));
  const proj = expDone > 0.05 ? done / expDone : NaN;
  const vw = q.vwapSeries(rth);
  const twap = rth.length ? q.mean(rth.map((x) => x.c)) : NaN;
  return (
    <>
      <Stats>
        <Stat label="Volume so far" value={done.toLocaleString()} sub={`${fmtPct(expDone, 0)} of a usual day by now`} />
        <Stat label="Projected day" value={Number.isFinite(proj) ? Math.round(proj).toLocaleString() : "—"} />
        <Stat label="VWAP benchmark" value={fmtN(vw.at(-1)?.vwap)} />
        <Stat label="TWAP benchmark" value={fmtN(twap)} />
      </Stats>
      <Card title="Volume curve (median share per 30 min, last 20 sessions)">
        <Columns values={curve.map((c) => c.share * 100)} labels={curve.map((c) => `${Math.floor(c.s / 60)}:${String(c.s % 60).padStart(2, "0")}`)} height={150} hl={curve.findIndex((c) => m >= c.s && m < c.s + 30)} />
      </Card>
      <Note>This is the schedule a VWAP algorithm follows: it trades each half-hour in proportion to that slot&apos;s usual share. Large orders worked this way leave the open and close heaviest.</Note>
    </>
  );
}
function ChangePoints({ r }: { r: BarsRes }) {
  const b = r.bars;
  const rr = q.logret(q.closes(b));
  const j = q.jumps(rr);
  const { days } = useDays(b);
  const daily = days.slice(-20).map((d) => q.realized(q.logret(q.closes(d.bars))));
  const cs = q.cusum(rr.slice(-600));
  return (
    <>
      <Stats>
        <Stat label="Jumps found" value={j.length} sub={`in ${b.length.toLocaleString()} bars`} />
        <Stat label="Jump share today" value={fmtPct(daily.at(-1)?.jumpShare ?? NaN, 0)} sub="of realized variance" />
        <Stat label="CUSUM now" value={`${fmtN(cs.up, 1)} / ${fmtN(cs.dn, 1)}`} sub="up / down, alarm at 5" />
      </Stats>
      <Card title="Jump share by session"><Columns values={daily.map((d) => d.jumpShare * 100)} labels={days.slice(-20).map((d) => d.day.slice(5))} height={130} color={C.amber} /></Card>
      <Card title="Latest jumps">
        <Table head={["When", "Move", "Bar"]} rows={j.slice(-12).reverse().map((i) => [`${fmtD(b[i + 1].t)} ${fmtT(b[i + 1].t)}`, <span key="m" className={tone(rr[i])}>{fmtS(rr[i] * 1e4, 1)} bp</span>, fmtN(b[i + 1].c)])} />
      </Card>
    </>
  );
}
function Reflexivity({ r }: { r: BarsRes }) {
  const { days } = useDays(r.bars);
  const rows = days.slice(-20).map((d) => {
    const rr = q.logret(q.closes(d.bars));
    const th = q.stdev(rr) * 1.5;
    const ev = rr.map((x) => (Math.abs(x) > th ? 1 : 0));
    const counts: number[] = [];
    for (let i = 0; i < ev.length; i += 6) counts.push(q.sum(ev.slice(i, i + 6)));
    return { day: d.day, n: q.branchingRatio(counts) };
  });
  const now = rows.at(-1)?.n ?? NaN;
  return (
    <>
      <Stats>
        <Stat label="Self-excitation today" value={fmtN(now)} sub={now > 0.7 ? "moves feeding on moves" : now > 0.4 ? "partly reflexive" : "mostly news-driven"} />
        <Stat label="20-session median" value={fmtN(q.median(rows.map((x) => x.n).filter(Number.isFinite)))} />
      </Stats>
      <Card title="Branching ratio by session"><Columns values={rows.map((x) => (Number.isFinite(x.n) ? x.n : 0))} labels={rows.map((x) => x.day.slice(5))} height={140} color={C.violet} /></Card>
      <Note>The branching ratio n is the share of large moves set off by earlier moves rather than by outside news (a Hawkes process). It is read from how clumped large bars are: n = 1 − 1/√(variance ÷ mean of counts per 30 minutes).</Note>
    </>
  );
}
function Impact({ r }: { r: BarsRes }) {
  const { days, today } = useDays(r.bars);
  const per = days.slice(-20).map((d) => ({ day: d.day, kyle: q.kyleLambda(d.bars), amihud: q.amihud(d.bars) }));
  const rth = today.filter((x) => q.isRth(x.t));
  const sd = q.stdev(q.diff(q.closes(rth.length > 20 ? rth : r.bars.slice(-80))));
  const dayVol = q.median(days.slice(-20, -1).map((d) => q.sum(d.bars.map((x) => x.v))));
  const dayRange = q.median(days.slice(-20, -1).map((d) => Math.max(...d.bars.map((x) => x.h)) - Math.min(...d.bars.map((x) => x.l))));
  return (
    <>
      <Stats>
        <Stat label="Kyle λ today" value={fmtN(per.at(-1)?.kyle, 4)} sub="pts per 1k signed contracts" />
        <Stat label="Amihud today" value={fmtN(per.at(-1)?.amihud, 3)} sub="|return| per volume ×10⁶" />
        <Stat label="Usual day volume" value={Math.round(dayVol).toLocaleString()} />
        <Stat label="Bar σ" value={`${fmtN(sd, 2)} pt`} />
      </Stats>
      <Card title="Expected impact of an order (square-root law)">
        <Table head={["Contracts", "Share of a day", "Impact (pts)"]} rows={[10, 50, 100, 500, 1000, 5000].map((Q) => [Q.toLocaleString(), fmtPct(Q / dayVol, 3), fmtN(0.5 * dayRange * Math.sqrt(Q / dayVol), 2)])} />
      </Card>
      <Card title="Kyle λ by session"><Columns values={per.map((x) => x.kyle)} labels={per.map((x) => x.day.slice(5))} height={120} /></Card>
      <Note>Impact ≈ Y × daily range × √(order ÷ daily volume) with Y = 0.5, the usual square-root law for futures.</Note>
    </>
  );
}
function Intrinsic({ r }: { r: BarsRes }) {
  const last = r.bars[r.bars.length - 1].c;
  const [th, setTh] = useState(10);
  const theta = th * (last / 21000);
  const b = r.bars.slice(-1000);
  const ev = useMemo(() => q.directionalChange(q.closes(b), theta), [b, theta]);
  const legs = ev.slice(1).map((e, i) => Math.abs(e.price - ev[i].price));
  const os = legs.map((l) => l / theta - 1);
  return (
    <>
      <div className="t-row"><Seg small value={th} options={[[5, "5 pt"], [10, "10 pt"], [20, "20 pt"], [40, "40 pt"]]} onChange={setTh} /><span className="t-source">NQ points, scaled to {fmtN(theta, 2)} here</span></div>
      <Stats>
        <Stat label="Events" value={ev.length} sub={`in ${b.length} bars`} />
        <Stat label="Mean leg" value={`${fmtN(q.mean(legs), 1)} pt`} />
        <Stat label="Overshoot" value={`${fmtN(q.mean(os), 2)}×θ`} sub="≈ 1 in a random walk" />
        <Stat label="Current mode" value={ev.at(-1)?.dir ?? "—"} />
      </Stats>
      <Candles bars={b} height={300} marks={ev.map((e) => ({ i: e.i, price: b[e.i].c, up: e.dir === "up" }))} />
      <Note>Intrinsic time counts the market&apos;s own events, not the clock: a directional change is a reversal of θ from the last extreme. An overshoot well above 1 means moves tend to run past the reversal size.</Note>
    </>
  );
}
function PathModels({ r }: { r: BarsRes }) {
  const c = q.closes(r.bars.slice(-600));
  const ou = q.ouFit(c.slice(-240));
  const k = q.kalmanTrend(c.slice(-240));
  const rr = q.logret(c);
  const h = q.hurst(rr), vr = q.varianceRatio(rr, 4);
  const sd = q.stdev(q.diff(c.slice(-240)));
  const last = c[c.length - 1];
  const sc = last / 21000;
  return (
    <>
      <Stats>
        <Stat label="OU half-life" value={ou && Number.isFinite(ou.halfLife) ? `${fmtN(ou.halfLife, 1)} bars` : "no pull"} sub={ou ? `mean ${fmtN(ou.mu)}` : ""} />
        <Stat label="OU z" value={fmtS(ou?.z)} tn={ou ? -ou.z : null} sub="distance from the mean in σ" />
        <Stat label="Kalman slope" value={`${fmtS(k?.slope.at(-1), 2)} pt/bar`} tn={k?.slope.at(-1)} />
        <Stat label="Hurst" value={fmtN(h)} sub={h > 0.53 ? "persistent" : h < 0.47 ? "anti-persistent" : "random"} />
        <Stat label="Variance ratio (4)" value={fmtN(vr)} />
      </Stats>
      <Card title="Chance to reach a distance within the next hour (first passage)">
        <Table head={["Distance (NQ pts)", "Here", "Chance"]} rows={[10, 20, 40, 60, 100].map((d) => [d, `${fmtN(d * sc, 1)} pt`, fmtPct(q.firstPassage(d * sc, sd, 12), 0)])} />
      </Card>
      <Note>Zero-drift reflection principle with the last 240 bars&apos; σ per 5-minute bar. The Ornstein–Uhlenbeck fit is an AR(1) on price; no half-life means the last 240 bars showed no pull back to a mean.</Note>
    </>
  );
}
function LeadLag({ a, b }: { a: BarsRes; b: BarsRes }) {
  const res = useMemo(() => {
    const mb = new Map(b.bars.map((x) => [x.t, x.c]));
    const pairs = a.bars.filter((x) => mb.has(x.t)).slice(-2000).map((x) => [x.c, mb.get(x.t)!]);
    const ra = q.logret(pairs.map((p) => p[0])), rb = q.logret(pairs.map((p) => p[1]));
    return { ll: q.leadLag(ra, rb, 6), n: pairs.length, c0: q.corr(ra, rb) };
  }, [a.bars, b.bars]);
  const best = res.ll.filter((x) => x.lag !== 0).reduce((m, x) => (Math.abs(x.r) > Math.abs(m.r) ? x : m), { lag: 0, r: 0 });
  return (
    <>
      <Stats>
        <Stat label="Same-bar correlation" value={fmtN(res.c0)} sub={`${res.n} aligned bars`} />
        <Stat label="Strongest lag" value={best.lag ? `${Math.abs(best.lag)} bar${Math.abs(best.lag) > 1 ? "s" : ""}` : "none"} sub={best.lag > 0 ? `${a.symbol} leads` : best.lag < 0 ? `${b.symbol} leads` : ""} />
        <Stat label="Its correlation" value={fmtN(best.r, 3)} />
      </Stats>
      <Card title={`Cross-correlation, ${a.symbol} vs ${b.symbol} (positive lag: ${a.symbol} first)`}><Columns values={res.ll.map((x) => x.r)} labels={res.ll.map((x) => String(x.lag))} signed height={140} hl={res.ll.findIndex((x) => x.lag === 0)} /></Card>
      <Note>At 5-minute bars the two indices move almost together; a lead shows as a lagged correlation that stands clearly above the others.</Note>
    </>
  );
}

/* ================= AGNT ================= */
export function AgentsView({ sym, tab }: VP) {
  const bq = useBars(sym, tab === 3 ? "1m" : "5m");
  return <BarsGate q={bq} min={300}>{(r) => (tab === 0 ? <Nowcast r={r} /> : tab === 1 ? <Blocks r={r} /> : tab === 2 ? <HourLiquidity r={r} /> : <Shadow r={r} />)}</BarsGate>;
}
/** 10/50/90 quantiles of log forward realized volatility and log volume, from a linear model plus its empirical residual quantiles. */
function nowcast(b: Bar[], h: number) {
  const r = q.logret(q.closes(b));
  const lrv = (i: number, n: number) => Math.log(Math.sqrt(q.sum(r.slice(Math.max(0, i - n), i).map((x) => x * x))) + 1e-9);
  const lv = (i: number, n: number) => Math.log(q.mean(b.slice(Math.max(0, i - n), i).map((x) => x.v)) + 1);
  const feat = (i: number) => { const m = q.et(b[i].t).min; return [1, lrv(i, 6), lrv(i, 78), lv(i, 6), Math.sin((2 * Math.PI * m) / 1440), Math.cos((2 * Math.PI * m) / 1440)]; };
  const X: number[][] = [], yr: number[] = [], yv: number[] = [];
  for (let i = 80; i < b.length - h; i += 2) {
    X.push(feat(i));
    yr.push(Math.log(Math.sqrt(q.sum(r.slice(i, i + h).map((x) => x * x))) + 1e-9));
    yv.push(Math.log(q.mean(b.slice(i + 1, i + 1 + h).map((x) => x.v)) + 1));
  }
  const fit = (y: number[]) => {
    const beta = q.ols(X, y);
    if (!beta) return null;
    const res = y.map((v, k) => v - X[k].reduce((s, x, j) => s + x * beta[j], 0));
    const f = feat(b.length - 1).reduce((s, x, j) => s + x * beta[j], 0);
    return [0.1, 0.5, 0.9].map((p) => Math.exp(f + q.quantile(res, p)));
  };
  return { rv: fit(yr), vol: fit(yv) };
}
function Nowcast({ r }: { r: BarsRes }) {
  const b = r.bars.slice(-4000);
  const last = b[b.length - 1].c;
  const res = useMemo(() => [3, 6, 12].map((h) => ({ h, ...nowcast(b, h) })), [b]);
  return (
    <>
      <Table
        head={["Horizon", "Move 10%", "Move 50%", "Move 90%", "Vol/bar 10%", "50%", "90%"]}
        align={["l"]}
        rows={res.map((x) => [`${x.h * 5} min`, ...(x.rv ?? [NaN, NaN, NaN]).map((v) => `${fmtN(v * last, 1)} pt`), ...(x.vol ?? [NaN, NaN, NaN]).map((v) => Math.round(v - 1).toLocaleString())])}
      />
      <Card title="Expected range over 30 minutes"><HBars rows={(res[1].rv ?? []).map((v, i) => ({ label: ["10th", "50th", "90th"][i], value: v * last, color: [C.tx3, C.blue, C.amber][i] }))} fmt={(v) => `±${fmtN(v, 1)} pt`} /></Card>
      <Note>Realized move = √(sum of squared returns) over the horizon, in points. Model: the log of each is regressed on recent and daily realized volatility, recent volume and the time of day; the 10/50/90 bands add the model&apos;s own error quantiles. Morphe fits quantile regressions directly; this location-shift version gives the same three bands.</Note>
    </>
  );
}
function Blocks({ r }: { r: BarsRes }) {
  const b = r.bars;
  const tr = q.trueRange(b);
  const out = useMemo(() => {
    const rows: { i: number; kind: string; volX: number; rngX: number }[] = [];
    for (let i = 100; i < b.length; i++) {
      const vm = q.median(b.slice(i - 100, i).map((x) => x.v)) || 1;
      const am = q.mean(tr.slice(i - 14, i)) || 1;
      const vx = b[i].v / vm, rx = tr[i] / am;
      if (vx >= 3 && rx >= 1.8 && Math.abs(b[i].c - b[i].o) >= 0.6 * (b[i].h - b[i].l)) rows.push({ i, kind: b[i].c > b[i].o ? "sweep up" : "sweep down", volX: vx, rngX: rx });
      else if (vx >= 3 && rx <= 0.8) rows.push({ i, kind: "block absorbed", volX: vx, rngX: rx });
    }
    return rows;
  }, [b, tr]);
  return (
    <>
      <Stats>
        <Stat label="Sweeps" value={out.filter((x) => x.kind.startsWith("sweep")).length} sub="big volume, wide range, one way" />
        <Stat label="Absorbed blocks" value={out.filter((x) => x.kind === "block absorbed").length} sub="big volume, price barely moved" />
      </Stats>
      <Candles bars={b} height={300} marks={out.map((x) => ({ i: x.i, price: x.kind === "sweep down" ? b[x.i].h : b[x.i].l, up: x.kind !== "sweep down", color: x.kind === "block absorbed" ? C.amber : undefined }))} />
      <Table head={["When", "What", "Price", "Volume ×", "Range ×"]} align={["l", "l"]} rows={out.slice(-15).reverse().map((x) => [`${fmtD(b[x.i].t)} ${fmtT(b[x.i].t)}`, <span key="k" className={x.kind === "sweep up" ? "text-[#4fe3f0]" : x.kind === "sweep down" ? "text-[#ff5fa8]" : "text-[#f4b740]"}>{x.kind}</span>, fmtN(b[x.i].c), fmtN(x.volX, 1), fmtN(x.rngX, 1)])} />
      <Note>From bars: a sweep is a bar with ≥ 3× its usual volume, ≥ 1.8× ATR and a body of at least 60% of its range; an absorbed block is ≥ 3× volume inside 0.8× ATR. Morphe sees each print and the book; these are the bar-level traces of the same events.</Note>
    </>
  );
}
function HourLiquidity({ r }: { r: BarsRes }) {
  const hrs = Array.from({ length: 24 }, (_, h) => (h + 18) % 24);
  const rows = hrs.map((h) => {
    const bs = r.bars.filter((x) => Math.floor(q.et(x.t).min / 60) === h);
    return { h, vol: q.median(bs.map((x) => x.v)), rng: q.median(bs.map((x) => x.h - x.l)), ami: q.amihud(bs) };
  });
  const lab = (h: number) => `${h}:00`;
  return (
    <>
      <Card title="Median volume per 5-minute bar, by hour (ET)"><Columns values={rows.map((x) => x.vol || 0)} labels={rows.map((x) => lab(x.h))} height={140} /></Card>
      <Card title="Median bar range, by hour"><Columns values={rows.map((x) => x.rng || 0)} labels={rows.map((x) => lab(x.h))} height={120} color={C.amber} /></Card>
      <Table head={["Hour ET", "Volume", "Range pt", "Illiquidity"]} align={["l"]} rows={rows.map((x) => [lab(x.h), Math.round(x.vol || 0).toLocaleString(), fmtN(x.rng, 2), fmtN(x.ami, 3)])} />
    </>
  );
}
function Shadow({ r }: { r: BarsRes }) {
  const { rthDay } = useDays(r.bars);
  const b = rthDay.length > 120 ? rthDay : r.bars.slice(-600);
  const v = b.map((x) => x.v);
  const ac = Array.from({ length: 30 }, (_, k) => q.corr(v.slice(0, -(k + 1)), v.slice(k + 1)));
  const quarter = b.filter((x) => q.et(x.t).min % 15 === 0).map((x) => x.v);
  const rest = b.filter((x) => q.et(x.t).min % 15 !== 0).map((x) => x.v);
  const ratio = q.mean(quarter) / q.mean(rest);
  const peaks = ac.map((r2, k) => ({ lag: k + 1, r: r2 })).filter((x, k) => k > 1 && x.r > ac[k - 1] && x.r > (ac[k + 1] ?? -1) && x.r > 0.1).sort((x, y) => y.r - x.r);
  return (
    <>
      <Stats>
        <Stat label="Clock bars" value={`${fmtN(ratio, 2)}×`} sub="volume on :00/:15/:30/:45 vs other minutes" />
        <Stat label="Repeating period" value={peaks[0] ? `${peaks[0].lag} min` : "none"} sub={peaks[0] ? `autocorrelation ${fmtN(peaks[0].r)}` : "no clear schedule"} />
      </Stats>
      <Card title="Volume autocorrelation by lag (minutes)"><Columns values={ac} labels={ac.map((_, k) => String(k + 1))} height={140} hl={peaks[0] ? peaks[0].lag - 1 : undefined} /></Card>
      <Note>Execution algorithms slice orders on a clock. A bump in volume every N minutes, or extra volume on the quarter hours, is the shadow of such a schedule. Read from today&apos;s 1-minute bars.</Note>
    </>
  );
}
