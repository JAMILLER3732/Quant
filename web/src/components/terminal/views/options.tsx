"use client";

// OPT: dealer positioning from the option chain, mapped onto the futures.
// Conventions follow Morphe's options guide: GEX = |γ| × weight × 100 × S² × 1%,
// net = calls − puts, the flip is the sign change of the 5-strike-smoothed net
// nearest spot, walls sit outside ±0.25% of spot, strikes map to the futures
// by the futures ÷ ETF ratio, hedge flow is read at 81 prices across ±2%.

import { useMemo, useState } from "react";
import * as q from "@/lib/terminal/quant";
import type { OptRow } from "@/lib/terminal/quant";
import { C, Card, HBars, Lines, Loading, Missing, Note, Seg, Source, Stat, Stats, Table, fmtN, fmtPct, useBars, useJson, type VP } from "../kit";
import { MULT } from "./shared";

type Chain = { underlying: string; spot: number; expiries: string[]; rows: (OptRow & { volume: number; bid: number; ask: number; iv: number; delta: number })[]; source: string; noOi?: boolean };
const UNDER: Record<string, string[]> = { NQ: ["QQQ", "NDX"], ES: ["SPY", "SPX"] };
const years = (e: string) => Math.max(1 / (365 * 6), (Date.parse(`${e}T20:00:00Z`) - Date.now()) / (365 * 864e5));

export function OptionsView({ sym, tab }: VP) {
  const [u, setU] = useState(UNDER[sym]?.[0] ?? "QQQ");
  const und = UNDER[sym]?.includes(u) ? u : UNDER[sym]?.[0] ?? "QQQ";
  const [wPick, setW] = useState<"oi" | "volume">("oi");
  const [exp, setExp] = useState<"all" | "0">("all");
  const ch = useJson<Chain>(`/api/vault/terminal/market?kind=options&u=${und}`, 5 * 60_000, 60_000);
  const fut = useBars(sym, "5m", "5d");
  const F = fut.data?.meta.last ?? NaN;
  const c = ch.data;
  const w = c?.noOi ? "volume" : wPick; // a trades-only tape (LSE) has no open interest
  const rows = useMemo(() => (!c ? [] : exp === "0" ? c.rows.filter((r) => r.expiry === c.expiries[0]) : c.rows), [c, exp]);
  const g = useMemo(() => (c ? q.gex(rows, c.spot, w) : null), [rows, c, w]);
  if (ch.err && !c) return <Missing text={`Options: ${ch.err}`} />;
  if (!c || !g) return <Loading text="Loading the option chain…" />;
  const S = c.spot;
  const ratio = Number.isFinite(F) && S ? F / S : NaN;
  const toF = (k: number | null) => (k === null || !Number.isFinite(ratio) ? null : k * ratio);
  const near = g.strikes.filter((s) => Math.abs(s.strike / S - 1) <= 0.03);
  const atm = c.expiries.map((e) => {
    const rs = c.rows.filter((r) => r.expiry === e && r.iv > 0);
    const k = rs.reduce((m, r) => (Math.abs(r.strike - S) < Math.abs(m.strike - S) ? r : m), rs[0]);
    const atmIv = q.mean(rs.filter((r) => r.strike === k?.strike).map((r) => r.iv));
    const p25 = rs.filter((r) => r.type === "put").reduce((m, r) => (Math.abs(Math.abs(r.delta) - 0.25) < Math.abs(Math.abs(m?.delta ?? 9) - 0.25) ? r : m), undefined as Chain["rows"][number] | undefined);
    const c25 = rs.filter((r) => r.type === "call").reduce((m, r) => (Math.abs(r.delta - 0.25) < Math.abs((m?.delta ?? 9) - 0.25) ? r : m), undefined as Chain["rows"][number] | undefined);
    return { e, atmIv, skew: p25 && c25 ? p25.iv - c25.iv : NaN };
  });
  const iv0 = atm[0]?.atmIv ?? NaN;
  const move = S * iv0 * Math.sqrt(1 / 252);
  const header = (
    <div className="t-row">
      <Seg small value={und} options={UNDER[sym] ?? ["QQQ"]} onChange={setU} />
      {c.noOi ? <span className="text-[11px] text-slate-400">{c.rows.some((r) => r.volume > 0) ? "weighted by volume" : "no option trades yet today: positioning fills in once the session trades"}</span> : <Seg small value={w} options={[["oi", "Open interest"], ["volume", "Volume"]]} onChange={setW} />}
      <Seg small value={exp} options={[["all", `${c.expiries.length} expiries`], ["0", "Nearest"]]} onChange={setExp} />
    </div>
  );
  const src = <Source>{c.source} · {und} {fmtN(S)} · {sym} {fmtN(F)} · ratio {fmtN(ratio, 4)} · weighted by {w === "oi" ? "open interest" : "today's volume (Morphe's default)"}</Source>;

  if (tab === 0) {
    const flow = q.hedgeFlow(rows, S, years(c.expiries[0]), (MULT[sym] ?? 20) * (F / S), w);
    return (
      <>
        {header}
        <Stats>
          <Stat label="Net GEX" value={`$${fmtN(g.total / 1e9, 2)}B`} tn={g.total} sub={g.total >= 0 ? "dealers long gamma: dampening" : "dealers short gamma: amplifying"} />
          <Stat label="Call wall" value={fmtN(toF(g.callWall))} sub={`${und} ${fmtN(g.callWall)}`} />
          <Stat label="Put wall" value={fmtN(toF(g.putWall))} sub={`${und} ${fmtN(g.putWall)}`} />
          <Stat label="Flip" value={fmtN(toF(g.flip))} sub={g.flip ? `${und} ${fmtN(g.flip)}` : "no sign change"} />
          <Stat label="Typical day move" value={`±${fmtN(move * ratio, 0)}`} sub={`ATM IV ${fmtPct(iv0)} · S×IV×√(1/252)`} />
        </Stats>
        <Card title="Net gamma by strike (futures price)">
          <HBars signed rows={near.slice().reverse().map((s) => ({ label: fmtN(toF(s.strike) ?? s.strike, 0), value: s.net / 1e6 }))} fmt={(v) => `${fmtN(v, 0)}M`} mark={fmtN(toF(g.flip !== null ? near.reduce((m, s) => (Math.abs(s.strike - (g.flip ?? 0)) < Math.abs(m.strike - (g.flip ?? 0)) ? s : m), near[0]).strike : null) ?? NaN, 0)} />
        </Card>
        <Card title="Dealer hedge flow if price goes there (contracts)">
          <Lines height={180} labels={flow.map((f) => fmtN(f.price * ratio, 0))} zero series={[{ values: flow.map((f) => f.contracts), color: C.amber, name: `${sym} contracts` }]} />
        </Card>
        <Note>Dealers are taken as long the calls and short the puts customers hold. Positive flow = dealers buy futures as price reaches that level. Hedge flow uses Black–Scholes deltas re-evaluated at 81 prices across ±2%, for the nearest expiry&apos;s time.</Note>
        {src}
      </>
    );
  }
  if (tab === 1) {
    return (
      <>
        {header}
        <Table
          head={[`${sym}`, "Strike", "Call GEX $M", "Put GEX $M", "Net $M", "Call Δ $M", "Put Δ $M", "Net Δ $M"]}
          rows={near.slice().reverse().map((s) => [fmtN(toF(s.strike), 0), fmtN(s.strike), fmtN(s.call / 1e6, 1), fmtN(s.put / 1e6, 1), fmtN(s.net / 1e6, 1), fmtN(s.dexC / 1e6, 1), fmtN(s.dexP / 1e6, 1), fmtN(s.dex / 1e6, 1)])}
        />
        <Note>Gamma exposure is dollars of delta per 1% move; delta exposure is dollars of underlying.</Note>
        {src}
      </>
    );
  }
  if (tab === 2) {
    const e0 = c.expiries[0];
    const ks = [...new Set(c.rows.filter((r) => r.expiry === e0 && Math.abs(r.strike / S - 1) <= 0.02).map((r) => r.strike))].sort((a, b) => b - a);
    const get = (k: number, t: "call" | "put") => c.rows.find((r) => r.expiry === e0 && r.strike === k && r.type === t);
    return (
      <>
        {header}
        <Table
          head={c.noOi ? ["Call delta", "Call IV", "Call vol", "Strike", sym, "Put vol", "Put IV", "Put delta"] : ["Call bid/ask", "Call IV", "Call OI", "Strike", sym, "Put OI", "Put IV", "Put bid/ask"]}
          rows={ks.map((k) => {
            const cc = get(k, "call"), p = get(k, "put");
            const strike = <b key="k" className={Math.abs(k - S) < S * 0.001 ? "text-[#f4b740]" : ""}>{fmtN(k)}</b>;
            if (c.noOi) return [fmtN(cc?.delta ?? NaN, 2), fmtPct(cc?.iv ?? NaN), (cc?.volume ?? 0).toLocaleString(), strike, fmtN(toF(k), 0), (p?.volume ?? 0).toLocaleString(), fmtPct(p?.iv ?? NaN), fmtN(p?.delta ?? NaN, 2)];
            return [cc ? `${fmtN(cc.bid)} / ${fmtN(cc.ask)}` : "—", fmtPct(cc?.iv ?? NaN), (cc?.oi ?? 0).toLocaleString(), strike, fmtN(toF(k), 0), (p?.oi ?? 0).toLocaleString(), fmtPct(p?.iv ?? NaN), p ? `${fmtN(p.bid)} / ${fmtN(p.ask)}` : "—"];
          })}
        />
        <Source>Expiry {e0} · strikes within ±2% of spot</Source>
      </>
    );
  }
  const smile = c.rows.filter((r) => r.expiry === c.expiries[0] && r.iv > 0 && Math.abs(r.strike / S - 1) <= 0.06 && ((r.type === "put" && r.strike <= S) || (r.type === "call" && r.strike >= S))).sort((a, b) => a.strike - b.strike);
  return (
    <>
      {header}
      <Stats>{atm.map((a) => <Stat key={a.e} label={a.e} value={fmtPct(a.atmIv)} sub={`25Δ skew ${fmtN(a.skew * 100, 1)} vol pts`} />)}</Stats>
      <div className="t-cols">
        <Card title="Term structure (ATM IV)"><Lines height={160} labels={atm.map((a) => a.e.slice(5))} series={[{ values: atm.map((a) => a.atmIv * 100), color: C.blue, name: "ATM IV %" }]} /></Card>
        <Card title="Nearest smile (OTM IV)"><Lines height={160} labels={smile.map((r) => fmtN(r.strike, 0))} series={[{ values: smile.map((r) => r.iv * 100), color: C.amber, name: "IV %" }]} /></Card>
      </div>
      <Note>Skew = IV of the put nearest −25Δ minus the call nearest +25Δ. Upward-sloping term structure is the calm default; inverted means near-term stress is priced.</Note>
      {src}
    </>
  );
}
