"use client";

import Link from "next/link";
import { useState } from "react";
import { useTabTitle } from "@/lib/vault/client";
import { useVault } from "@/components/vault/VaultContext";
import { Field, Input, PageHeader, Panel, Select, Stat } from "@/components/vault/ui";

export default function InstrumentsPage() {
  useTabTitle("instruments.yaml");
  const { config, fmt, lang, isAdmin } = useVault();
  const [filter, setFilter] = useState("");
  const [cls, setCls] = useState("");
  const classes = [...new Set(config.instruments.map((i) => i.assetClass))];
  const list = config.instruments.filter(
    (i) => (!cls || i.assetClass === cls) && (!filter || `${i.symbol} ${i.name} ${i.exchange}`.toLowerCase().includes(filter.toLowerCase()))
  );

  // calculators share an instrument
  const [sym, setSym] = useState(config.instruments[0]?.symbol ?? "");
  const ins = config.instruments.find((i) => i.symbol === sym);
  const pointValue = ins ? ins.tickValue / ins.tickSize : 0;

  const [move, setMove] = useState("10");
  const [moveUnit, setMoveUnit] = useState<"points" | "ticks">("points");
  const [qty, setQty] = useState("1");
  const ticks = ins ? (moveUnit === "ticks" ? Number(move) : Number(move) / ins.tickSize) : 0;
  const moveDollars = ins ? ticks * ins.tickValue * (Number(qty) || 0) : 0;

  const [acct, setAcct] = useState("50000");
  const [riskPct, setRiskPct] = useState("1");
  const [stop, setStop] = useState("8");
  const [stopUnit, setStopUnit] = useState<"points" | "ticks">("ticks");
  const stopTicks = ins ? (stopUnit === "ticks" ? Number(stop) : Number(stop) / ins.tickSize) : 0;
  const riskPerContract = ins ? stopTicks * ins.tickValue : 0;
  const riskBudget = (Number(acct) || 0) * ((Number(riskPct) || 0) / 100);
  const contracts = riskPerContract > 0 ? Math.floor(riskBudget / riskPerContract) : 0;

  const [comm, setComm] = useState("2.25");
  const [slip, setSlip] = useState("1");
  const [rr, setRr] = useState("2");
  const [target, setTarget] = useState("16");
  const rtCost = ins ? 2 * (Number(comm) || 0) + 2 * (Number(slip) || 0) * ins.tickValue : 0;
  const rtCostTicks = ins && ins.tickValue ? rtCost / ins.tickValue : 0;
  const tgtTicks = Number(target) || 0;
  const R = Number(rr) || 1;
  // break-even win rate with costs: p*(W - c) = (1-p)*(L + c), W = target, L = target / R
  const W = tgtTicks * (ins?.tickValue ?? 0);
  const L = W / R;
  const beWin = W + L > 0 ? (L + rtCost) / (W + L) : 0;

  return (
    <>
      <PageHeader
        path={["instruments.yaml"]}
        title="instruments.yaml"
        sub={<>contract specs used for tick/$ conversion across the vault{isAdmin && <> · edit in <Link href="/vault/workspace" className="underline">workspace.config</Link></>}</>}
      />
      <div className="grid gap-v xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Panel title="contract specs" actions={<span className="text-v-muted">{list.length} contracts</span>}>
          <div className="mb-3 grid gap-2 sm:grid-cols-3">
            <Input placeholder="filter…" value={filter} onChange={(e) => setFilter(e.target.value)} className="sm:col-span-2" />
            <Select value={cls} onChange={setCls} placeholder="asset class: *" options={classes} />
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full text-xs">
              <thead className="text-left text-v-muted">
                <tr>{["symbol", "name", "exch", "class", "tick", "$/tick", "$/point", "micro", "hours"].map((h) => <th key={h} className="py-1 pr-3 font-normal">{h}</th>)}</tr>
              </thead>
              <tbody>
                {list.map((i) => (
                  <tr key={i.symbol} className={`border-t border-v-border/50 hover:bg-v-bg3 cursor-pointer ${i.symbol === sym ? "bg-v-sel/50" : ""}`} onClick={() => setSym(i.symbol)}>
                    <td className="py-row pr-3 font-semibold text-v-type">{i.symbol}</td>
                    <td className="py-row pr-3">{i.name}</td>
                    <td className="py-row pr-3 text-v-muted">{i.exchange}</td>
                    <td className="py-row pr-3 text-v-muted">{i.assetClass}</td>
                    <td className="py-row pr-3 tabular-nums text-v-num">{i.tickSize}</td>
                    <td className="py-row pr-3 tabular-nums text-v-num">{fmt.money(i.tickValue, 2)}</td>
                    <td className="py-row pr-3 tabular-nums text-v-num">{fmt.money(i.tickValue / i.tickSize, 2)}</td>
                    <td className="py-row pr-3 text-v-type">{i.micro ?? ""}</td>
                    <td className="py-row pr-3 text-v-cmt">{i.hours}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-2 text-[11px] text-v-cmt">{lang.comment} verify specs with the exchange before trading — contract terms change. Click a row to load it into the calculators.</div>
        </Panel>

        <div className="space-y-4">
          <Panel title="instrument">
            <Select value={sym} onChange={setSym} options={config.instruments.map((i) => ({ value: i.symbol, label: `${i.symbol} — ${i.name}` }))} />
            {ins && <div className="mt-2 text-xs text-v-muted">tick {ins.tickSize} = {fmt.money(ins.tickValue, 2)} · 1 point = {fmt.money(pointValue, 2)}</div>}
          </Panel>

          <Panel title={<span><span className="text-v-fn">tick_value</span>(move, qty)</span>}>
            <div className="grid grid-cols-3 gap-2">
              <Field label="move" type="float"><Input type="number" step="any" value={move} onChange={(e) => setMove(e.target.value)} /></Field>
              <Field label="unit"><Select value={moveUnit} onChange={(v) => setMoveUnit(v as "points" | "ticks")} options={["points", "ticks"]} /></Field>
              <Field label="contracts" type="int"><Input type="number" value={qty} onChange={(e) => setQty(e.target.value)} /></Field>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Stat label="ticks" value={fmt.num(ticks, 2)} />
              <Stat label="P&L" value={fmt.money(moveDollars, 2)} tone={moveDollars >= 0 ? "ok" : "err"} />
            </div>
          </Panel>

          <Panel title={<span><span className="text-v-fn">position_size</span>(account, risk%, stop)</span>}>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Field label="account" type="$"><Input type="number" value={acct} onChange={(e) => setAcct(e.target.value)} /></Field>
              <Field label="risk" type="%"><Input type="number" step="0.1" value={riskPct} onChange={(e) => setRiskPct(e.target.value)} /></Field>
              <Field label="stop" type="float"><Input type="number" step="any" value={stop} onChange={(e) => setStop(e.target.value)} /></Field>
              <Field label="unit"><Select value={stopUnit} onChange={(v) => setStopUnit(v as "points" | "ticks")} options={["ticks", "points"]} /></Field>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2">
              <Stat label="risk budget" value={fmt.money(riskBudget)} />
              <Stat label="$ risk / contract" value={fmt.money(riskPerContract, 2)} />
              <Stat label="contracts" value={contracts} tone={contracts > 0 ? "accent" : "err"} />
            </div>
            {contracts === 0 && riskPerContract > 0 && ins?.micro && (
              <div className="mt-2 text-xs text-v-warn">⚠ risk per contract exceeds budget — consider the micro ({ins.micro}).</div>
            )}
          </Panel>

          <Panel title={<span><span className="text-v-fn">break_even</span>(costs, R:R)</span>}>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Field label="comm" type="$/side"><Input type="number" step="any" value={comm} onChange={(e) => setComm(e.target.value)} /></Field>
              <Field label="slippage" type="ticks/side"><Input type="number" step="any" value={slip} onChange={(e) => setSlip(e.target.value)} /></Field>
              <Field label="target" type="ticks"><Input type="number" step="any" value={target} onChange={(e) => setTarget(e.target.value)} /></Field>
              <Field label="reward:risk" type="float"><Input type="number" step="0.1" value={rr} onChange={(e) => setRr(e.target.value)} /></Field>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2">
              <Stat label="round-trip cost" value={fmt.money(rtCost, 2)} />
              <Stat label="cost in ticks" value={fmt.num(rtCostTicks, 2)} />
              <Stat label="break-even win %" value={fmt.pct(beWin)} tone="warn" />
            </div>
            <div className="mt-2 text-[11px] text-v-cmt">{lang.comment} without costs: {fmt.pct(1 / (1 + R))}. Costs add {fmt.pct(beWin - 1 / (1 + R))} to the hurdle.</div>
          </Panel>
        </div>
      </div>
    </>
  );
}
