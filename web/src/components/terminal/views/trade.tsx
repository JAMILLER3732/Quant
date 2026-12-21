"use client";

// Trade functions: CHRT, LVLS, BRF, JRNL, SGNL, PORT and SOCL.

import { useEffect, useMemo, useRef, useState } from "react";
import clsx from "clsx";
import * as q from "@/lib/terminal/quant";
import type { Bar } from "@/lib/terminal/quant";
import { levelBook } from "@/lib/terminal/levels";
import { catalogue, type Study } from "@/lib/terminal/studies";
import { EXAMPLES, runScript } from "@/lib/terminal/script";
import { computeMetrics, equityCurve, histogram } from "@/lib/vault/metrics";
import {
  BarsGate, C, Candles, Card, Columns, HBars, Lines, Loading, Missing, Note, SERIES, Seg, Source, Stat, Stats, Table,
  NumInput, fmtD, fmtN, fmtPct, fmtS, fmtT, jfetch, tone, useBars, useDays, useJson, type BarsRes, type VP,
} from "../kit";
import { RecordsView } from "./desk";
import { MULT, downloadText, fwd, sessionVwap, signalHolds, useItems, type Cond, type SignalDef } from "./shared";

const IVS = ["1m", "5m", "15m", "60m", "1d"] as const;
const GRADE_TONE: Record<string, string> = { "A+": "bull", A: "bull", B: "amber", C: "" };

/* ================= CHRT ================= */
export function ChartView({ sym, tab }: VP) {
  const [iv, setIv] = useState<(typeof IVS)[number]>("5m");
  const bq = useBars(sym, tab === 0 ? iv : "5m");
  return (
    <BarsGate q={bq}>
      {(r) => (tab === 0 ? <ChartMain r={r} sym={sym} iv={iv} setIv={setIv} /> : tab === 1 ? <Profiles r={r} /> : tab === 2 ? <Tpo r={r} /> : <LevelRecord r={r} />)}
    </BarsGate>
  );
}

type ScriptItem = { code: string };
function ChartMain({ r, sym, iv, setIv }: { r: BarsRes; sym: string; iv: (typeof IVS)[number]; setIv: (v: (typeof IVS)[number]) => void }) {
  const [on, setOn] = useState<Record<string, boolean>>({ vwap: true, levels: true, book: false, script: false });
  const [pane, setPane] = useState<"Delta" | "CVD" | "RSI" | "None">("Delta");
  const [scr, setScr] = useState(EXAMPLES[0].code);
  const saved = useItems<ScriptItem>("script");
  const b = r.bars;
  const vw = useMemo(() => (iv === "1d" ? [] : sessionVwap(b)), [b, iv]);
  const lv = useMemo(() => (iv === "1d" ? [] : q.dailyLevels(b)), [b, iv]);
  const book = useMemo(() => (on.book && iv !== "1d" ? levelBook(b, sym).book : []), [b, sym, on.book, iv]);
  const sres = useMemo(() => (on.script ? runScript(scr, b) : null), [on.script, scr, b]);
  const paneVals = useMemo(() => {
    if (pane === "Delta") return q.bulkBuy(b).map((x) => x.delta);
    if (pane === "CVD") return q.cvd(b);
    if (pane === "RSI") return q.rsi(q.closes(b)).map((v) => (v === null ? null : v - 50));
    return null;
  }, [b, pane]);
  const scriptPane = sres?.plots.find((p) => !p.overlay);
  const hl = [
    ...(on.levels ? lv.map((l) => ({ price: l.price, label: l.label, color: l.kind === "vwap" ? C.blue : l.kind === "prior" ? C.amber : C.tx2, dash: l.kind !== "prior" })) : []),
    ...book.map((l) => ({ price: l.price, label: `${l.grade} ${l.families.join("+")}`, color: l.side === "above" ? C.bear : C.bull })),
    ...(sres?.hlines.map((h) => ({ price: h.price, label: h.name, color: C.violet })) ?? []),
  ];
  return (
    <>
      <div className="t-row">
        <Seg small value={iv} options={[...IVS]} onChange={(v) => setIv(v)} />
        <Seg small value={pane} options={["Delta", "CVD", "RSI", "None"]} onChange={setPane} />
        {(["vwap", "levels", "book", "script"] as const).map((k) => (
          <button key={k} className={clsx("t-pill", on[k] && "bull")} onClick={() => setOn({ ...on, [k]: !on[k] })}>{on[k] ? "●" : "○"} {k === "book" ? "LVLS book" : k}</button>
        ))}
      </div>
      <Candles
        bars={b}
        height={380}
        lines={[
          ...(on.vwap && vw.length ? [{ values: vw, color: C.blue, name: "VWAP" }] : []),
          ...(sres?.plots.filter((p) => p.overlay).map((p, i) => ({ values: p.values, name: p.name, color: SERIES[(i + 2) % SERIES.length] })) ?? []),
        ]}
        hlines={hl}
        marks={sres?.alerts.flatMap((a) => a.at.map((i) => ({ i, price: b[i].l, up: true, color: C.violet }))) ?? []}
        pane={scriptPane && on.script ? { values: scriptPane.values, kind: "line", name: scriptPane.name } : paneVals ? { values: paneVals, kind: pane === "RSI" ? "line" : "bars", name: pane === "RSI" ? "RSI − 50" : pane } : undefined}
        shade={iv === "1d" ? undefined : (t) => (q.isRth(t) ? null : "rgba(255,255,255,0.025)")}
      />
      {on.script && (
        <Card title="Script on the chart" right={
          <select className="t-select" onChange={(e) => { const v = e.target.value; const ex = EXAMPLES.find((x) => x.name === v); const it = saved.items?.find((x) => String(x.id) === v); setScr(ex?.code ?? it?.data.code ?? scr); }}>
            <optgroup label="Examples">{EXAMPLES.map((x) => <option key={x.name} value={x.name}>{x.name}</option>)}</optgroup>
            {!!saved.items?.length && <optgroup label="Saved">{saved.items.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</optgroup>}
          </select>
        }>
          {sres?.error ? <span className="text-[12.5px] text-[#ff5fa8]">{sres.error}</span> : <Note>{sres?.plots.length ?? 0} plots, {sres?.alerts.reduce((s, a) => s + a.at.length, 0) ?? 0} alerts, ran in {fmtN(sres?.ms ?? 0, 1)} ms. Edit scripts in SCRP.</Note>}
        </Card>
      )}
      <Source>{r.source} · {r.interval} · {b.length.toLocaleString()} bars · wheel or pinch to zoom, drag to pan · shaded = outside 9:30–4:00 ET</Source>
    </>
  );
}

function Profiles({ r }: { r: BarsRes }) {
  const { days } = useDays(r.bars);
  const [which, setWhich] = useState(0);
  const d = days[days.length - 1 - which];
  const p = useMemo(() => (d ? q.profile(d.bars) : null), [d]);
  if (!d || !p) return <Loading text="Not enough sessions yet." />;
  const nodes = q.volumeNodes(p, 5), thin = q.thinNodes(p, 4);
  const rows = p.prices.map((pr, i) => ({ label: fmtN(pr, 2), value: p.vols[i], color: pr >= p.val && pr <= p.vah ? (pr === p.poc ? C.amber : C.blue) : C.tx3 })).reverse();
  return (
    <>
      <div className="t-row">
        <Seg small value={which} options={[[0, "Today"], [1, "Prior"], [2, "2 back"], [3, "3 back"]]} onChange={setWhich} />
        <span className="t-source">{d.day} session · {d.bars.length} bars</span>
      </div>
      <Stats>
        <Stat label="POC" value={fmtN(p.poc)} />
        <Stat label="Value area high" value={fmtN(p.vah)} />
        <Stat label="Value area low" value={fmtN(p.val)} />
        <Stat label="Row size" value={`${fmtN(p.step)} pt`} />
      </Stats>
      <div className="t-cols">
        <Card title="Volume at price"><HBars rows={rows} fmt={(v) => (v / 1000).toFixed(1) + "k"} mark={fmtN(p.poc, 2)} /></Card>
        <div className="grid content-start gap-2.5">
          <Card title="Volume nodes"><Table head={["Price", "Volume"]} rows={nodes.map((n) => [fmtN(n.price), Math.round(n.vol).toLocaleString()])} /></Card>
          <Card title="Thin prices (low-volume nodes)"><Table head={["Price", "Volume"]} rows={thin.map((n) => [fmtN(n.price), Math.round(n.vol).toLocaleString()])} /></Card>
          <Note>Value area holds 70% of the session&apos;s volume around the POC. Volume is spread evenly over each bar&apos;s range, so the profile is an estimate from bars, not a tick profile.</Note>
        </div>
      </div>
    </>
  );
}

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
export function tpo(b: Bar[], rows = 48) {
  if (!b.length) return null;
  const hi = Math.max(...b.map((x) => x.h)), lo = Math.min(...b.map((x) => x.l));
  const step = q.niceStep(hi - lo, rows);
  const base = Math.floor(lo / step) * step;
  const n = Math.floor((hi - base) / step) + 1;
  const t0 = b[0].t;
  const cells: string[] = Array(n).fill("");
  for (const x of b) {
    const k = Math.floor((x.t - t0) / 1800_000);
    const ch = LETTERS[k % LETTERS.length];
    for (let i = Math.floor((x.l - base) / step); i <= Math.floor((x.h - base) / step); i++) if (!cells[i].includes(ch)) cells[i] += ch;
  }
  let poc = 0;
  cells.forEach((c, i) => { if (c.length > cells[poc].length) poc = i; });
  const singles = cells.filter((c) => c.length === 1).length;
  const ib = b.filter((x) => x.t - t0 < 3600_000);
  return { step, base, cells, poc: base + poc * step, singles, ibHi: Math.max(...ib.map((x) => x.h)), ibLo: Math.min(...ib.map((x) => x.l)) };
}
export function Tpo({ r }: { r: BarsRes }) {
  const { today, rthDay } = useDays(r.bars);
  const [rth, setRth] = useState(true);
  const b = rth ? rthDay.filter((x) => q.isRth(x.t)) : today;
  const t = useMemo(() => tpo(b), [b]);
  if (!t) return <Missing text="No bars in this session yet." data={false} />;
  return (
    <>
      <div className="t-row"><Seg small value={rth ? 1 : 0} options={[[1, "New York (RTH)"], [0, "Whole session"]]} onChange={(v) => setRth(v === 1)} /></div>
      <Stats>
        <Stat label="TPO POC" value={fmtN(t.poc)} />
        <Stat label="Initial balance" value={`${fmtN(t.ibLo)} – ${fmtN(t.ibHi)}`} sub={`${fmtN(t.ibHi - t.ibLo)} pt`} />
        <Stat label="Single prints" value={t.singles} sub="rows touched once" />
      </Stats>
      <Card title="Time at price (A = first 30 minutes)">
        <div className="t-tablewrap font-mono text-[11.5px] leading-[1.35]">
          {t.cells.map((c, i) => ({ c, i })).reverse().map(({ c, i }) => (
            <div key={i} className="flex gap-3 whitespace-nowrap">
              <span className={clsx("w-20 text-right", t.base + i * t.step === t.poc ? "text-[#f4b740]" : "text-slate-500")}>{fmtN(t.base + i * t.step)}</span>
              <span className={c.length === 1 ? "text-[#ff5fa8]" : "text-slate-200"}>{c}</span>
            </div>
          ))}
        </div>
      </Card>
    </>
  );
}

/** What each kind of reference price did over the last sessions: touched, held or broke in New York hours. */
function LevelRecord({ r }: { r: BarsRes }) {
  const rec = useMemo(() => {
    const days = q.byDay(r.bars);
    const agg = new Map<string, { days: number; touched: number; held: number; broke: number }>();
    let start = 0;
    for (let d = 0; d < days.length; d++) {
      const end = start + days[d].bars.length;
      if (d >= 2) {
        const rth = days[d].bars.filter((x) => q.isRth(x.t));
        const pre = r.bars.slice(0, start + days[d].bars.findIndex((x) => q.isRth(x.t)));
        if (rth.length > 10 && pre.length) {
          const tol = rth[0].c * 0.00012;
          for (const l of q.dailyLevels(pre).filter((x) => !["open", "ib", "vwap"].includes(x.kind))) {
            const o = q.levelOutcome(rth, l.price, tol);
            const a = agg.get(l.label) ?? { days: 0, touched: 0, held: 0, broke: 0 };
            a.days++;
            if (o.touches) { a.touched++; if (o.held >= o.broke && o.held) a.held++; else if (o.broke) a.broke++; }
            agg.set(l.label, a);
          }
        }
      }
      start = end;
    }
    return [...agg.entries()].sort((a, b) => b[1].touched / b[1].days - a[1].touched / a[1].days);
  }, [r.bars]);
  if (!rec.length) return <Loading text="Needs a few sessions of bars." />;
  return (
    <>
      <Table
        head={["Level (set before 9:30)", "Sessions", "Touched", "Held", "Broke"]}
        align={["l"]}
        rows={rec.map(([k, a]) => [k, a.days, fmtPct(a.touched / a.days, 0), a.touched ? fmtPct(a.held / a.touched, 0) : "—", a.touched ? fmtPct(a.broke / a.touched, 0) : "—"])}
      />
      <Note>Held = six bars after the touch closed back on the side price came from; broke = closed through by more than 1.2 bp. Counted in New York hours only, from levels known before the open.</Note>
    </>
  );
}

/* ================= LVLS ================= */
export function LevelsView({ sym, tab }: VP) {
  const bq = useBars(sym, "5m");
  return <BarsGate q={bq} min={300}>{(r) => <LevelsBody r={r} sym={sym} tab={tab} />}</BarsGate>;
}
function LevelsBody({ r, sym, tab }: { r: BarsRes; sym: string; tab: number }) {
  const lb = useMemo(() => levelBook(r.bars, sym), [r.bars, sym]);
  const { today } = useDays(r.bars);
  const last = r.bars[r.bars.length - 1].c;
  const fam = (f: string[]) => f.map((x) => <span key={x} className="t-pill !h-5 mr-1">{x}</span>);
  if (tab === 1) {
    const tdBars = today.length ? today : r.bars.slice(-120);
    const off = r.bars.length - tdBars.length;
    return (
      <>
        <Candles
          bars={tdBars}
          height={360}
          initial={tdBars.length}
          hlines={[
            ...lb.book.map((l) => ({ price: l.price, label: `${l.grade} · ${l.state}`, color: l.side === "above" ? C.bear : C.bull })),
            ...lb.plan.map((p) => ({ price: p.price, label: `plan ${p.kind} · ${p.status}`, color: C.amber, dash: true })),
          ]}
        />
        <Card title="Candidates price met today">
          <Table head={["Price", "Dist", "Tests", "State", "Grade"]} rows={lb.candidates.filter((c) => c.tests > 0 || ["broken", "spent", "used", "chopped"].includes(c.state)).slice(0, 12).map((c) => [fmtN(c.price), fmtS(c.dist, 1), c.tests, c.state, c.grade])} />
        </Card>
        <Note>Spent = three tests; used = tested and left; chopped = two flips through it; broken = more than 6 pt through and held 300 s and 20 pt. Offsets scale from NQ by price. {off ? "" : ""}</Note>
      </>
    );
  }
  return (
    <>
      <Stats>
        <Stat label="Last" value={fmtN(last)} />
        <Stat label="Primary" value={lb.primary ? fmtN(lb.primary.price) : "none"} sub={lb.primary ? `${lb.primary.grade} · ${fmtS(lb.primary.dist, 1)} pt · reach ${fmtPct(lb.primary.reach, 0)}` : "no level met every rule"} />
        <Stat label="Seated" value={lb.book.length} sub={`of ${lb.candidates.length} candidates`} />
        <Stat label="Clusters" value={lb.clusters.length} sub="walls on 5/10/20 sessions" />
      </Stats>
      <Card title="Book: two seats a side">
        {lb.book.length ? (
          <div className="t-list">
            {lb.book.map((l) => (
              <div key={l.price} className="grid gap-1">
                <div className="flex items-center justify-between gap-2">
                  <b className={clsx("text-[15px] tabular-nums", l.side === "above" ? "text-[#ff5fa8]" : "text-[#4fe3f0]")}>{fmtN(l.price)} <span className="text-[12px] text-slate-400">{fmtS(l.dist, 1)} pt</span></b>
                  <span className={clsx("t-pill", GRADE_TONE[l.grade])}>{l.grade} · {Math.round(l.score)}</span>
                </div>
                <div className="flex flex-wrap items-center gap-1 text-[12px] text-slate-400">{fam(l.families)} reach {fmtPct(l.reach, 0)} · rank {fmtN(l.rank, 1)} · stop {fmtN(l.stop)} · target {fmtN(l.target)}</div>
                <span className="text-[12px] text-slate-500">{l.why.join("; ")}</span>
              </div>
            ))}
          </div>
        ) : <Note>No level passes every rule right now (reach ≥ 35%, score ≥ 40, or ≥ 50 when only today&apos;s evidence backs it).</Note>}
      </Card>
      <div className="t-cols">
        <Card title="New York plan (09:25)">
          {lb.plan.length ? <Table head={["Wall", "Kind", "Dist", "Reach", "Status", "Best 30m"]} rows={lb.plan.map((p) => [fmtN(p.price), p.kind, fmtS(p.dist, 1), fmtPct(p.reach, 0), p.status, p.best === null ? "—" : fmtN(p.best, 1)])} /> : <Note>Written at 09:25 ET from multi-day walls at least 15 pt away and untraded since 18:00. Held = +20 before −15.</Note>}
        </Card>
        <Card title="Clusters (stop 15, target 20)">
          {lb.clusters.length ? <Table head={["Price", "Dist", "Persistence", "Stop", "Target"]} rows={lb.clusters.map((c) => [fmtN(c.price), fmtS(c.dist, 1), `${fmtN(c.pers, 1)}×`, fmtN(c.stop), fmtN(c.target)])} /> : <Note>No wall is seen on all of the 5, 10 and 20-session horizons.</Note>}
        </Card>
      </div>
      <Card title="Side list and anchors">
        <Table head={["Price", "Side", "Dist", "Persistence"]} rows={lb.side.map((s) => [fmtN(s.price), s.side, fmtS(s.dist, 1), `${fmtN(s.pers, 1)}×`])} />
        <div className="mt-2 flex flex-wrap gap-1">{lb.anchors.slice(0, 12).map((a) => <span key={a.label} className="t-pill">{a.label} {fmtN(a.price)}</span>)}</div>
      </Card>
      <Source>Rules from Morphe&apos;s LVLS guide, built from {r.source} 5-minute bars ({r.bars.length.toLocaleString()}). Evidence within 6 pt merges; two families ×1.4, three ×1.8; grades A+ ≥ 75, A ≥ 60, B ≥ 45.</Source>
    </>
  );
}

/* ================= BRF ================= */
export function snapshot(sym: string, b: Bar[]) {
  const last = b[b.length - 1];
  const days = q.byDay(b);
  const td = days[days.length - 1]?.bars ?? [];
  const prevClose = days[days.length - 2]?.bars.at(-1)?.c ?? NaN;
  const studies = catalogue(b.slice(-2000));
  const reg = q.regimeStrip(b.slice(-400));
  const lb = levelBook(b, sym);
  const lv = q.dailyLevels(b).map((l) => ({ ...l, dist: l.price - last.c })).sort((a, c) => Math.abs(a.dist) - Math.abs(c.dist)).slice(0, 8);
  const vw = q.vwapSeries(td);
  return {
    sym, at: new Date(last.t).toISOString(), last: last.c, change: last.c - prevClose, changePct: (last.c / prevClose - 1) * 100,
    sessionHigh: Math.max(...td.map((x) => x.h)), sessionLow: Math.min(...td.map((x) => x.l)), vwap: vw.at(-1)?.vwap ?? null,
    regime: reg, studies: studies.map((s) => ({ id: s.id, name: s.name, value: s.value, text: s.text, kind: s.kind })),
    levels: lv, primary: lb.primary, book: lb.book.map((x) => ({ price: x.price, grade: x.grade, dist: x.dist, families: x.families, reach: x.reach })),
  };
}
type Msg = { role: "user" | "assistant"; content: string };
export function BriefView({ sym }: VP) {
  const bq = useBars(sym, "5m");
  return <BarsGate q={bq} min={300}>{(r) => <BriefBody r={r} sym={sym} />}</BarsGate>;
}
function BriefBody({ r, sym }: { r: BarsRes; sym: string }) {
  const snap = useMemo(() => snapshot(sym, r.bars), [r.bars, sym]);
  const [hist, setHist] = useState<Msg[]>([]);
  const [qn, setQn] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const s = (id: string) => snap.studies.find((x) => x.id === id);
  const h = s("hurst"), vr = s("volreg"), ofi = s("ofi"), vp = s("vpin");
  const lines = [
    `${sym} ${fmtN(snap.last)} is ${fmtS(snap.change)} (${fmtS(snap.changePct)}%) on the session, ${snap.vwap ? `${snap.last >= snap.vwap ? "above" : "below"} VWAP ${fmtN(snap.vwap)}` : "with no VWAP yet"}.`,
    `Trend: the 20-bar average is ${snap.regime.trend === "up" ? "above" : snap.regime.trend === "down" ? "below" : "level with"} the 60-bar one; volatility is ${snap.regime.vol} (${fmtN(snap.regime.ratio)}× its 100-bar median).`,
    h ? `Hurst ${h.text}: ${h.value > 0.53 ? "moves have been persisting" : h.value < 0.47 ? "moves have been reverting" : "no memory either way"}.` : "",
    vr ? `Volatility regime: ${vr.text}.` : "",
    ofi && vp ? `Flow: order-flow imbalance ${ofi.text}, VPIN ${vp.text}.` : "",
    snap.primary ? `Primary level ${fmtN(snap.primary.price)} (${snap.primary.grade}, ${fmtS(snap.primary.dist, 1)} pt, reach ${fmtPct(snap.primary.reach, 0)}).` : "No level qualifies as primary right now.",
    `Nearest references: ${snap.levels.slice(0, 4).map((l) => `${l.label} ${fmtN(l.price)} (${fmtS(l.dist, 1)})`).join(", ")}.`,
  ].filter(Boolean);
  const ask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qn.trim()) return;
    setBusy(true); setErr(null);
    const next: Msg[] = [...hist, { role: "user", content: qn.trim() }];
    try {
      const j = await jfetch<{ text: string; model: string }>("/api/vault/terminal/brief", { method: "POST", body: JSON.stringify({ snapshot: snap, question: qn.trim(), history: hist }) });
      setHist([...next, { role: "assistant", content: j.text }]);
      setQn("");
    } catch (e2) {
      setErr((e2 as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Card title={`Desk read · ${fmtT(Date.parse(snap.at))} ET`}>
        <div className="grid gap-1.5 text-[13.5px] leading-relaxed text-slate-200">{lines.map((l, i) => <p key={i}>{l}</p>)}</div>
      </Card>
      <Card title="Ask the desk">
        <div className="grid gap-2">
          {hist.map((m, i) => (
            <div key={i} className={clsx("rounded-xl px-3 py-2 text-[13px] leading-relaxed whitespace-pre-wrap", m.role === "user" ? "bg-[#1a1a1e] text-slate-200" : "text-slate-300")}>{m.content}</div>
          ))}
          <form className="flex gap-2" onSubmit={ask}>
            <input className="t-input" value={qn} onChange={(e) => setQn(e.target.value)} placeholder="e.g. What would change this read?" />
            <button className="t-btn pri" disabled={busy}>{busy ? "…" : "Ask"}</button>
          </form>
          {err && <Missing text={err} />}
          <Note>Answers use only the numbers in this snapshot, through your linked Claude or Gemini key. It describes the read; it does not give trade advice.</Note>
        </div>
      </Card>
    </>
  );
}

/* ================= JRNL ================= */
type TradeItem = { sym: string; side: "long" | "short"; entry: number; exit: number; qty: number; at: string; pnl: number; pts: number; note: string; snap?: { regime?: string; vol?: string; primary?: number | null; vwap?: number | null; last?: number } };
export function JournalView({ sym, tab }: VP) {
  const it = useItems<TradeItem>("trade");
  const bq = useBars(sym, "5m");
  const [f, setF] = useState({ side: "long" as "long" | "short", entry: "", exit: "", qty: "1", note: "" });
  const [err, setErr] = useState<string | null>(null);
  const trades = (it.items ?? []).filter((x) => x.mine).sort((a, b) => a.data.at.localeCompare(b.data.at));
  if (tab === 2) return <RecordsView kind="entries" />;
  if (tab === 1) {
    if (trades.length < 2) return <Missing text="Log at least two trades to see statistics." data={false} />;
    const tr = trades.map((t) => ({ pnl: t.data.pnl, t: t.data.at, side: t.data.side, sym: t.data.sym }));
    const m = computeMetrics(tr);
    const eq = equityCurve(tr);
    const hgm = histogram(tr.map((t) => t.pnl), 16);
    const bySide = (["long", "short"] as const).map((s) => { const x = tr.filter((t) => t.side === s); return [s, x.length, x.length ? fmtPct(x.filter((t) => t.pnl > 0).length / x.length, 0) : "—", fmtN(x.reduce((a, t) => a + t.pnl, 0), 0)]; });
    return (
      <>
        <Stats>
          <Stat label="Net P&L" value={`$${fmtN(m.net_pnl, 0)}`} tn={m.net_pnl} />
          <Stat label="Trades" value={m.trades ?? 0} />
          <Stat label="Win rate" value={fmtPct(m.win_rate ?? NaN, 0)} />
          <Stat label="Profit factor" value={fmtN(m.profit_factor)} />
          <Stat label="Expectancy" value={`$${fmtN(m.avg_trade, 0)}`} tn={m.avg_trade} />
          <Stat label="Max drawdown" value={`$${fmtN(m.max_drawdown, 0)}`} />
        </Stats>
        <Card title="Equity"><Lines series={[{ values: eq.equity, color: C.bull, name: "Equity" }, { values: eq.drawdown, color: C.bear, name: "Drawdown" }]} zero height={200} /></Card>
        <div className="t-cols">
          <Card title="P&L per trade"><Columns values={hgm.map((h) => h.count)} labels={hgm.map((h) => fmtN((h.x0 + h.x1) / 2, 0))} height={140} /></Card>
          <Card title="By side"><Table head={["Side", "Trades", "Win", "Net $"]} align={["l"]} rows={bySide} /></Card>
        </div>
      </>
    );
  }
  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    const entry = Number(f.entry), exit = Number(f.exit), qty = Number(f.qty) || 1;
    if (!Number.isFinite(entry) || !Number.isFinite(exit) || !entry || !exit) { setErr("Enter an entry and an exit price."); return; }
    const pts = (exit - entry) * (f.side === "long" ? 1 : -1);
    const b = bq.data?.bars;
    let snap: TradeItem["snap"];
    if (b && b.length > 400) {
      const rs = q.regimeStrip(b.slice(-400));
      const lb = levelBook(b, sym);
      const vw = q.vwapSeries(q.byDay(b).at(-1)?.bars ?? []);
      snap = { regime: rs.trend, vol: rs.vol, primary: lb.primary?.price ?? null, vwap: vw.at(-1)?.vwap ?? null, last: b.at(-1)!.c };
    }
    try {
      await it.save(`${sym} ${f.side} ${entry}→${exit}`, { sym, side: f.side, entry, exit, qty, at: new Date().toISOString(), pts, pnl: pts * qty * (MULT[sym] ?? 1), note: f.note, snap });
      setF({ ...f, entry: "", exit: "", note: "" });
    } catch (e2) {
      setErr((e2 as Error).message);
    }
  };
  const csv = () => downloadText(`journal-${new Date().toISOString().slice(0, 10)}.csv`, ["at,sym,side,qty,entry,exit,points,pnl,regime,vol,primary,vwap,note", ...trades.map((t) => [t.data.at, t.data.sym, t.data.side, t.data.qty, t.data.entry, t.data.exit, t.data.pts, t.data.pnl, t.data.snap?.regime ?? "", t.data.snap?.vol ?? "", t.data.snap?.primary ?? "", t.data.snap?.vwap ?? "", JSON.stringify(t.data.note ?? "")].join(","))].join("\n"), "text/csv");
  return (
    <>
      <Card title="Log a trade">
        <form className="grid gap-2" onSubmit={add}>
          <div className="t-row">
            <Seg value={f.side} options={["long", "short"]} onChange={(v) => setF({ ...f, side: v })} />
            <span className="t-pill">{sym} · ${MULT[sym]}/pt</span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <input className="t-input" inputMode="decimal" placeholder="Entry" value={f.entry} onChange={(e) => setF({ ...f, entry: e.target.value })} />
            <input className="t-input" inputMode="decimal" placeholder="Exit" value={f.exit} onChange={(e) => setF({ ...f, exit: e.target.value })} />
            <input className="t-input" inputMode="numeric" placeholder="Contracts" value={f.qty} onChange={(e) => setF({ ...f, qty: e.target.value })} />
          </div>
          <input className="t-input" placeholder="Why you took it (optional)" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
          <div className="t-row"><button className="t-btn pri">Save with the desk&apos;s read</button>{err && <span className="text-[12px] text-[#ff5fa8]">{err}</span>}</div>
          <Note>Each trade is saved with what the desk read when you logged it: trend, volatility state, the primary level and VWAP.</Note>
        </form>
      </Card>
      <Card title={`Trades (${trades.length})`} right={trades.length ? <><button className="t-btn" onClick={csv}>CSV</button><button className="t-btn" onClick={() => downloadText("journal.json", JSON.stringify(trades.map((t) => t.data), null, 2), "application/json")}>JSON</button></> : null}>
        {it.err ? <Missing text={it.err} data={false} /> : !it.items ? <Loading /> : !trades.length ? <Note>No trades yet.</Note> : (
          <Table
            head={["When", "Side", "Entry", "Exit", "Pts", "$", "Read", ""]}
            align={["l", "l"]}
            rows={trades.slice().reverse().map((t) => [
              `${fmtD(Date.parse(t.data.at))} ${fmtT(Date.parse(t.data.at))}`, `${t.data.sym} ${t.data.side} ×${t.data.qty}`, fmtN(t.data.entry), fmtN(t.data.exit),
              <span key="p" className={tone(t.data.pts)}>{fmtS(t.data.pts)}</span>, <span key="d" className={tone(t.data.pnl)}>{fmtN(t.data.pnl, 0)}</span>,
              t.data.snap ? `${t.data.snap.regime} · ${t.data.snap.vol}` : "—",
              <button key="x" className="text-slate-500 hover:text-[#ff5fa8]" onClick={() => it.remove(t.id)} title="Delete this trade">✕</button>,
            ])}
          />
        )}
      </Card>
    </>
  );
}

/* ================= SGNL ================= */
export function SignalsView({ sym, tab }: VP) {
  const bq = useBars(sym, "5m");
  return <BarsGate q={bq} min={400}>{(r) => <SignalsBody r={r} tab={tab} />}</BarsGate>;
}
function SignalsBody({ r, tab }: { r: BarsRes; tab: number }) {
  const it = useItems<SignalDef>("signal");
  const studies = useMemo(() => catalogue(r.bars.slice(-2000)), [r.bars]);
  const last = r.bars[r.bars.length - 1].c;
  if (tab === 0) return <SignalBuilder studies={studies} last={last} save={it.save} />;
  if (tab === 1) return <SignalLive items={it.items} studies={studies} last={last} remove={it.remove} />;
  return <SignalBacktest items={it.items} bars={r.bars} />;
}
const KIND_HELP = { regime: "Regime: a slow filter on what kind of market it is", level: "Level: a price to be near", trigger: "Trigger: the moment to act" };
function SignalBuilder({ studies, last, save }: { studies: Study[]; last: number; save: (n: string, d: SignalDef) => Promise<number> }) {
  const [name, setName] = useState("");
  const [dir, setDir] = useState<"long" | "short">("long");
  const [hold, setHold] = useState(12);
  const [conds, setConds] = useState<Cond[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const addCond = (s: Study) => setConds([...conds, { id: s.id, op: s.kind === "level" ? "near" : ">", v: s.kind === "level" ? Math.round(last * 0.0005 * 4) / 4 : Number(s.value.toPrecision(2)) }]);
  const now = signalHolds({ dir, conds, hold }, studies, last);
  return (
    <>
      <Card title="Components">
        {(["regime", "level", "trigger"] as const).map((k) => (
          <div key={k} className="mb-2">
            <div className="t-kick mb-1">{KIND_HELP[k]}</div>
            <div className="flex flex-wrap gap-1">{studies.filter((s) => s.kind === k).map((s) => <button key={s.id} className="t-pill" title={s.desc} onClick={() => addCond(s)}>+ {s.name} <span className="text-slate-500">{s.text}</span></button>)}</div>
          </div>
        ))}
      </Card>
      <Card title="Your model" right={<span className={clsx("t-pill", now ? "green" : "")}>{now === null ? "incomplete" : now ? "true now" : "false now"}</span>}>
        <div className="grid gap-2">
          {conds.map((c, i) => {
            const s = studies.find((x) => x.id === c.id);
            return (
              <div key={i} className="flex flex-wrap items-center gap-2 text-[13px]">
                <span className="min-w-[140px] font-semibold">{s?.name ?? c.id}</span>
                <select className="t-select" value={c.op} onChange={(e) => setConds(conds.map((x, j) => (j === i ? { ...x, op: e.target.value as Cond["op"] } : x)))}>
                  <option value=">">above</option><option value="<">below</option><option value="near">within pts of</option>
                </select>
                <NumInput className="!w-24" signed value={c.v} onChange={(v) => setConds(conds.map((x, j) => (j === i ? { ...x, v } : x)))} />
                <span className="text-slate-500">now {s?.text}</span>
                <button className="ml-auto text-slate-500 hover:text-[#ff5fa8]" onClick={() => setConds(conds.filter((_, j) => j !== i))}>✕</button>
              </div>
            );
          })}
          {!conds.length && <Note>Add a regime, a level and a trigger from the components above. Every condition must hold for the model to fire.</Note>}
          <div className="t-row">
            <Seg value={dir} options={["long", "short"]} onChange={setDir} />
            <span className="text-[12.5px] text-slate-400">hold</span>
            <NumInput className="!w-20" int min={1} max={200} value={hold} onChange={setHold} />
            <span className="text-[12.5px] text-slate-400">bars</span>
          </div>
          <div className="t-row">
            <input className="t-input !w-56" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
            <button className="t-btn pri" disabled={!conds.length} onClick={async () => { try { await save(name || `${dir} model`, { dir, conds, hold }); setMsg("Saved. See it under Live and Backtest."); } catch (e) { setMsg((e as Error).message); } }}>Save model</button>
            {msg && <span className="text-[12px] text-slate-400">{msg}</span>}
          </div>
        </div>
      </Card>
    </>
  );
}
function SignalLive({ items, studies, last, remove }: { items: { id: number; name: string; data: SignalDef; mine: boolean; author: string }[] | null; studies: Study[]; last: number; remove: (id: number) => Promise<void> }) {
  const prev = useRef<Record<number, boolean>>({});
  const [perm, setPerm] = useState<string>(typeof Notification === "undefined" ? "unsupported" : Notification.permission);
  const rows = (items ?? []).map((s) => ({ s, on: signalHolds(s.data, studies, last) }));
  useEffect(() => {
    for (const { s, on } of rows) {
      if (on && prev.current[s.id] === false && perm === "granted") {
        // phones only allow notices from a service worker and throw here
        try { new Notification(`Signal: ${s.name}`, { body: `${s.data.dir} · hold ${s.data.hold} bars · price ${fmtN(last)}` }); } catch { /* the pill below still turns */ }
      }
      prev.current[s.id] = !!on;
    }
  });
  if (!items) return <Loading />;
  if (!items.length) return <Missing text="No saved models yet. Build one under Builder." data={false} />;
  return (
    <>
      <div className="t-row">
        {perm === "default" && <button className="t-btn" onClick={() => Notification.requestPermission().then(setPerm)}>Turn on alerts</button>}
        <span className="t-source">{perm === "granted" ? "Alerts on: you get a notice when a model turns true." : perm === "denied" ? "Alerts are blocked in this browser." : ""} Re-evaluated with every new bar.</span>
      </div>
      {rows.map(({ s, on }) => (
        <Card key={s.id} title={s.name} right={<><span className={clsx("t-pill", on ? "green" : "")}>{on === null ? "missing data" : on ? `TRUE · ${s.data.dir}` : "false"}</span>{s.mine && <button className="t-btn bad" onClick={() => remove(s.id)}>Delete</button>}</>}>
          <div className="grid gap-1 text-[12.5px]">
            {s.data.conds.map((c, i) => {
              const st = studies.find((x) => x.id === c.id);
              const ok = st ? (c.op === "near" ? Math.abs(last - st.value) <= c.v : c.op === ">" ? st.value > c.v : st.value < c.v) : null;
              return <div key={i} className="flex justify-between gap-2"><span>{st?.name ?? c.id} {c.op === "near" ? `within ${c.v} pt` : `${c.op} ${c.v}`}</span><span className={ok ? "text-[#41d17d]" : "text-slate-500"}>{st?.text ?? "—"} {ok ? "✓" : "·"}</span></div>;
            })}
            {!s.mine && <span className="text-slate-500">shared by {s.author}</span>}
          </div>
        </Card>
      ))}
    </>
  );
}
function SignalBacktest({ items, bars }: { items: { id: number; name: string; data: SignalDef }[] | null; bars: Bar[] }) {
  const [sel, setSel] = useState<number | null>(null);
  const [res, setRes] = useState<{ trades: { i: number; pts: number }[]; evals: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const s = items?.find((x) => x.id === (sel ?? items?.[0]?.id));
  const run = () => {
    if (!s) return;
    setBusy(true); setRes(null);
    setTimeout(() => {
      const b = bars.slice(-3000), every = 6, win = 600;
      const trades: { i: number; pts: number }[] = [];
      let evals = 0, busyUntil = -1;
      for (let i = win; i < b.length - 1; i += every) {
        if (i < busyUntil) continue;
        evals++;
        const st = catalogue(b.slice(i - win, i + 1));
        if (signalHolds(s.data, st, b[i].c)) { trades.push({ i, pts: fwd(b, i, s.data.hold, s.data.dir) }); busyUntil = i + s.data.hold; }
      }
      setRes({ trades: trades.filter((t) => Number.isFinite(t.pts)), evals });
      setBusy(false);
    }, 20);
  };
  if (!items) return <Loading />;
  if (!items.length) return <Missing text="Save a model under Builder first." data={false} />;
  const pts = res?.trades.map((t) => t.pts) ?? [];
  const eq = pts.reduce<number[]>((a, p) => [...a, (a[a.length - 1] ?? 0) + p], []);
  return (
    <>
      <div className="t-row">
        <select className="t-select" value={s?.id} onChange={(e) => { setSel(Number(e.target.value)); setRes(null); }}>{items.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
        <button className="t-btn pri" onClick={run} disabled={busy}>{busy ? "Running…" : "Run backtest"}</button>
      </div>
      {res && (
        <>
          <Stats>
            <Stat label="Trades" value={pts.length} sub={`${res.evals} checks, every 6 bars`} />
            <Stat label="Win rate" value={pts.length ? fmtPct(pts.filter((p) => p > 0).length / pts.length, 0) : "—"} />
            <Stat label="Avg points" value={fmtS(q.mean(pts))} tn={q.mean(pts)} />
            <Stat label="Total points" value={fmtS(q.sum(pts), 1)} tn={q.sum(pts)} />
          </Stats>
          {pts.length > 1 && <Card title="Cumulative points"><Lines series={[{ values: eq, color: C.bull, name: "Points" }]} zero height={180} /></Card>}
          <Note>Every 6 bars over the last {Math.min(3000, bars.length).toLocaleString()} bars, the study catalogue is recomputed from the 600 bars before that moment only (no look-ahead). When the model is true it enters at that close and exits after its hold; it does not re-enter while in a trade. No costs are taken off.</Note>
        </>
      )}
    </>
  );
}

/* ================= PORT ================= */
export function PortfolioView({ sym }: VP) {
  const bq = useBars(sym, "5m");
  const it = useItems<SignalDef>("signal");
  return (
    <BarsGate q={bq} min={400}>
      {(r) => {
        const studies = catalogue(r.bars.slice(-2000));
        const last = r.bars[r.bars.length - 1].c;
        if (!it.items) return <Loading />;
        if (!it.items.length) return <Missing text="Save signal models in SGNL; the portfolio lets each vote only when its regime conditions hold." data={false} />;
        const rows = it.items.map((s) => {
          const kinds = s.data.conds.map((c) => studies.find((x) => x.id === c.id)?.kind);
          const regime = s.data.conds.filter((_, i) => kinds[i] === "regime");
          const fits = regime.length ? signalHolds({ ...s.data, conds: regime }, studies, last) : true;
          const fires = signalHolds(s.data, studies, last);
          return { s, fits, fires, vote: fits && fires ? (s.data.dir === "long" ? 1 : -1) : 0 };
        });
        const fit = rows.filter((x) => x.fits);
        const net = q.sum(rows.map((x) => x.vote));
        return (
          <>
            <Stats>
              <Stat label="Models" value={rows.length} />
              <Stat label="Fit today's regime" value={fit.length} />
              <Stat label="Net vote" value={fmtS(net, 0)} tn={net} sub={net > 0 ? "long lean" : net < 0 ? "short lean" : "no lean"} />
            </Stats>
            <Table head={["Model", "Side", "Regime fits", "Fires now", "Vote"]} align={["l"]} rows={rows.map((x) => [x.s.name, x.s.data.dir, x.fits === null ? "—" : x.fits ? "yes" : "no", x.fires === null ? "—" : x.fires ? "yes" : "no", <b key="v" className={tone(x.vote)}>{fmtS(x.vote, 0)}</b>])} />
            <Note>A model&apos;s regime conditions decide whether it belongs to today; only those that fit vote, and only when all their conditions hold.</Note>
          </>
        );
      }}
    </BarsGate>
  );
}

/* ================= SOCL ================= */
type ChatMsg = { id: number; body: string; created_at: string; member_id: number; display_name: string; username: string; avatar_color?: string };
type Person = { id: number; display_name: string; username: string; role: string; last_seen_at: string | null };
export function SocialView({ tab }: VP) {
  const [ch, setCh] = useState("general");
  const [body, setBody] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const j = useJson<{ messages: ChatMsg[]; channels: { channel: string; n: number }[]; people: Person[]; me: number }>(`/api/vault/terminal/chat?channel=${ch}`, 6000, 3000);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [j.data?.messages.length]);
  if (tab === 1) {
    if (!j.data) return <Loading />;
    return <Table head={["Member", "Role", "Last seen"]} align={["l", "l"]} rows={j.data.people.map((p) => [p.display_name || p.username, p.role, p.last_seen_at ? `${fmtD(Date.parse(p.last_seen_at))} ${fmtT(Date.parse(p.last_seen_at))}` : "—"])} />;
  }
  const chans = [...new Set(["general", "nq", "es", "levels", "ideas", ...(j.data?.channels.map((c) => c.channel) ?? [])])];
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!body.trim()) return;
    try { await jfetch("/api/vault/terminal/chat", { method: "POST", body: JSON.stringify({ channel: ch, body }) }); setBody(""); j.reload(); } catch (e2) { setErr((e2 as Error).message); }
  };
  return (
    <>
      <div className="t-row">{chans.map((c) => <button key={c} className={clsx("t-pill", c === ch && "bull")} onClick={() => setCh(c)}>#{c}</button>)}</div>
      <Card title={`#${ch}`}>
        <div className="grid max-h-[420px] gap-2 overflow-y-auto">
          {!j.data ? <Loading /> : !j.data.messages.length ? <Note>No messages in #{ch} yet.</Note> : j.data.messages.map((m) => (
            <div key={m.id} className="text-[13px] leading-snug">
              <b className={m.member_id === j.data!.me ? "text-[#4fe3f0]" : "text-slate-200"}>{m.display_name || m.username}</b>
              <span className="ml-2 text-[11px] text-slate-500">{fmtT(Date.parse(m.created_at))}</span>
              <p className="whitespace-pre-wrap text-slate-300">{m.body}</p>
            </div>
          ))}
          <div ref={end} />
        </div>
      </Card>
      <form className="flex gap-2" onSubmit={send}>
        <input className="t-input" value={body} onChange={(e) => setBody(e.target.value)} placeholder={`Message #${ch}`} maxLength={4000} />
        <button className="t-btn pri">Send</button>
      </form>
      {err && <span className="text-[12px] text-[#ff5fa8]">{err}</span>}
    </>
  );
}
