"use client";

import { useMemo, useState } from "react";
import { useFetch } from "@/lib/vault/client";
import { computeMetrics, parseTrades, type Trade } from "@/lib/vault/metrics";
import type { Dataset, Experiment, Strategy } from "@/lib/vault/types";
import MarkdownEditor from "../MarkdownEditor";
import { CustomFieldsForm, formatMetric, missingRequired, ParamsEditor } from "../parts";
import { useVault } from "../VaultContext";
import { Btn, Combo, Field, Input, Panel, Select, TagInput, Textarea, Toggle, useSay } from "../ui";

export type ExperimentDraft = Partial<Experiment>;

export default function ExperimentForm({
  initial,
  onSubmit,
  onCancel,
  submitLabel = "save",
  draftKey,
}: {
  initial: ExperimentDraft;
  onSubmit: (d: ExperimentDraft) => Promise<void>;
  onCancel?: () => void;
  submitLabel?: string;
  draftKey?: string;
}) {
  const { config, toast, fmt, lang } = useVault();
  const say = useSay();
  const strategies = useFetch<{ items: Strategy[] }>("r/strategies?limit=500&sort=name&dir=asc");
  const datasets = useFetch<{ items: Dataset[] }>("r/datasets?limit=500&sort=name&dir=asc");
  const [d, setD] = useState<ExperimentDraft>({
    title: "", run_type: "backtest", sample: "in-sample", status: "complete", verdict: "pending", code_ref: "", instrument: "",
    timeframe: "", params: {}, metrics: {}, trades: [], notes_md: "", tags: [], custom: {}, ...initial,
  });
  const [busy, setBusy] = useState(false);
  const [paste, setPaste] = useState("");
  const [cumulative, setCumulative] = useState(false);
  const [deductCosts, setDeductCosts] = useState(false);
  const [autoMetrics, setAutoMetrics] = useState(true);
  const [parseMsg, setParseMsg] = useState<string[]>([]);
  const set = <K extends keyof ExperimentDraft>(k: K, v: ExperimentDraft[K]) => setD((x) => ({ ...x, [k]: v }));

  const instrument = config.instruments.find((i) => i.symbol === d.instrument?.toUpperCase());
  const costPerTrade = useMemo(() => {
    const contracts = Number(d.contracts) || 1;
    const comm = Number(d.commission) || 0;
    const slip = Number(d.slippage_ticks) || 0;
    return contracts * (2 * comm + 2 * slip * (instrument?.tickValue ?? 0));
  }, [d.contracts, d.commission, d.slippage_ticks, instrument]);

  const computed = useMemo(() => computeMetrics(d.trades ?? [], d.initial_capital ? Number(d.initial_capital) : null), [d.trades, d.initial_capital]);

  const loadTrades = (text: string) => {
    const r = parseTrades(text, cumulative);
    let trades: Trade[] = r.trades;
    if (deductCosts && costPerTrade > 0) trades = trades.map((t) => ({ ...t, pnl: +(t.pnl - costPerTrade).toFixed(4) }));
    set("trades", trades);
    setParseMsg([
      `parsed ${trades.length} trades${r.columns.length ? ` from columns [${r.columns.join(", ")}]` : ""}${deductCosts && costPerTrade ? `; deducted ${fmt.money(costPerTrade, 2)} round-trip cost each` : ""}`,
      ...r.errors,
    ]);
  };

  const submit = async () => {
    if (!d.title?.trim()) return toast("title is required", "err");
    const miss = missingRequired(config.customFields.experiments, d.custom ?? {});
    if (miss) return toast(miss, "err");
    setBusy(true);
    try {
      const metrics: Record<string, number | null> = { ...(d.metrics ?? {}) };
      if (autoMetrics && (d.trades?.length ?? 0) > 0) {
        // computed values fill anything not explicitly overridden by hand
        for (const [k, v] of Object.entries(computed)) if (metrics[k] === undefined || metrics[k] === null) metrics[k] = v;
      }
      for (const k of Object.keys(metrics)) if (metrics[k] === null || Number.isNaN(metrics[k])) delete metrics[k];
      await onSubmit({ ...d, metrics });
      if (draftKey) localStorage.removeItem(`vault-draft:${draftKey}`);
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), "err");
    } finally {
      setBusy(false);
    }
  };

  const strat = strategies.data?.items.find((s) => s.id === d.strategy_id);

  return (
    <div className="space-y-4">
      <Panel title="run config">
        <div className="grid gap-v md:grid-cols-6">
          <Field label="title" type="str" className="md:col-span-4">
            <Input value={d.title} onChange={(e) => set("title", e.target.value)} placeholder="ORB 30m, ATR filter, 2019-2023 IS" autoFocus />
          </Field>
          <Field label="code_ref" type="git sha | tag" className="md:col-span-2">
            <Input value={d.code_ref} onChange={(e) => set("code_ref", e.target.value)} placeholder="a1b2c3d / v0.3.1" />
          </Field>
          <Field label="strategy" type="Strategy?" className="md:col-span-3">
            <Select
              value={d.strategy_id ? String(d.strategy_id) : ""}
              onChange={(v) => {
                const s = strategies.data?.items.find((x) => String(x.id) === v);
                setD((x) => ({
                  ...x,
                  strategy_id: v ? Number(v) : null,
                  instrument: x.instrument || s?.instruments[0] || "",
                  timeframe: x.timeframe || s?.timeframe || "",
                }));
              }}
              placeholder={`— ${lang.nil} —`}
              options={(strategies.data?.items ?? []).map((s) => ({ value: String(s.id), label: s.name }))}
            />
          </Field>
          <Field label="dataset" type="Dataset?" className="md:col-span-3">
            <Select value={d.dataset_id ? String(d.dataset_id) : ""} onChange={(v) => set("dataset_id", v ? Number(v) : null)} placeholder={`— ${lang.nil} —`} options={(datasets.data?.items ?? []).map((x) => ({ value: String(x.id), label: x.name }))} />
          </Field>
          <Field label="run_type" type="RunType" className="md:col-span-2">
            <Select value={d.run_type ?? ""} onChange={(v) => set("run_type", v)} options={config.runTypes} />
          </Field>
          <Field label="sample" type="Sample" className="md:col-span-2">
            <Select value={d.sample ?? ""} onChange={(v) => set("sample", v)} options={config.samples} />
          </Field>
          <Field label="status" type="str" className="md:col-span-1">
            <Select value={d.status ?? "complete"} onChange={(v) => set("status", v)} options={["planned", "running", "complete", "failed"]} />
          </Field>
          <Field label="verdict" type="Verdict" className="md:col-span-1">
            <Select value={d.verdict ?? "pending"} onChange={(v) => set("verdict", v)} options={config.verdicts.map((x) => ({ value: x.id, label: x.label }))} />
          </Field>
          <Field label="instrument" type="Symbol" className="md:col-span-2" hint={instrument ? `${instrument.name} · tick ${instrument.tickSize} = ${fmt.money(instrument.tickValue, 2)}` : undefined}>
            <Combo id="exp-ins" value={d.instrument ?? ""} onChange={(v) => set("instrument", v.toUpperCase())} options={config.instruments.map((i) => i.symbol)} />
          </Field>
          <Field label="timeframe" type="str" className="md:col-span-2">
            <Combo id="exp-tf" value={d.timeframe ?? ""} onChange={(v) => set("timeframe", v)} options={config.timeframes} />
          </Field>
          <Field label="period_start" type="date" className="md:col-span-1">
            <Input type="date" value={d.period_start ?? ""} onChange={(e) => set("period_start", e.target.value || null)} />
          </Field>
          <Field label="period_end" type="date" className="md:col-span-1">
            <Input type="date" value={d.period_end ?? ""} onChange={(e) => set("period_end", e.target.value || null)} />
          </Field>
          <Field label="contracts" type="float" className="md:col-span-1">
            <Input type="number" step="any" value={d.contracts ?? ""} onChange={(e) => set("contracts", e.target.value)} />
          </Field>
          <Field label="commission" type="$/side/ct" className="md:col-span-1">
            <Input type="number" step="any" value={d.commission ?? ""} onChange={(e) => set("commission", e.target.value)} placeholder="2.25" />
          </Field>
          <Field label="slippage" type="ticks/side" className="md:col-span-1">
            <Input type="number" step="any" value={d.slippage_ticks ?? ""} onChange={(e) => set("slippage_ticks", e.target.value)} placeholder="1" />
          </Field>
          <Field label="initial_capital" type="$" className="md:col-span-1" hint="enables CAGR / DD%">
            <Input type="number" step="any" value={d.initial_capital ?? ""} onChange={(e) => set("initial_capital", e.target.value)} placeholder="50000" />
          </Field>
          <Field label="tags" type="list[str]" className="md:col-span-2">
            <TagInput value={d.tags ?? []} onChange={(v) => set("tags", v)} suggestions={config.tags.map((t) => t.name)} />
          </Field>
        </div>
      </Panel>

      <Panel
        title="params"
        actions={strat && Object.keys(strat.params ?? {}).length > 0 ? <Btn size="sm" onClick={() => set("params", { ...strat.params, ...(d.params ?? {}) })}>⇣ inherit from strategy</Btn> : undefined}
      >
        <ParamsEditor value={(d.params as Record<string, unknown>) ?? {}} onChange={(v) => set("params", v)} />
      </Panel>

      <Panel title="trade log" actions={<span className="text-v-muted">{d.trades?.length ?? 0} trades loaded</span>}>
        <div className="space-y-2">
          <div className="text-xs text-v-cmt">
            {lang.comment} paste a CSV/TSV export from NinjaTrader, TradeStation, Sierra, QuantConnect, backtrader, vectorbt… or a single column of P&L numbers.
            Recognized headers: pnl / profit / net profit, date / exit time, side, symbol.
          </div>
          <Textarea rows={6} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={"exit_time,side,pnl\n2024-01-02 10:31,long,437.50\n2024-01-03 09:58,short,-212.50"} />
          <div className="flex flex-wrap items-center gap-3">
            <Btn size="sm" variant="primary" disabled={!paste.trim()} onClick={() => loadTrades(paste)}>parse()</Btn>
            <label className="cursor-pointer text-xs text-v-accent hover:underline">
              ⤒ upload .csv
              <input
                type="file"
                accept=".csv,.tsv,.txt"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  if (f.size > 10_000_000) return toast("file too large (10 MB max)", "err");
                  const text = await f.text();
                  setPaste(text.slice(0, 200_000));
                  loadTrades(text);
                  e.target.value = "";
                }}
              />
            </label>
            <Toggle checked={cumulative} onChange={setCumulative} label="values are cumulative equity" />
            <Toggle checked={deductCosts} onChange={setDeductCosts} label={`P&L is gross → deduct costs (${fmt.money(costPerTrade, 2)}/trade)`} />
            {(d.trades?.length ?? 0) > 0 && <Btn size="sm" variant="danger" onClick={() => { set("trades", []); setParseMsg([]); }}>clear trades</Btn>}
          </div>
          {parseMsg.map((m, i) => (
            <div key={i} className={`text-xs ${i === 0 ? "text-v-ok" : "text-v-warn"}`}>{i === 0 ? "✓" : "⚠"} {m}</div>
          ))}
          {deductCosts && !instrument && Number(d.slippage_ticks) > 0 && (
            <div className="text-xs text-v-warn">⚠ slippage can&apos;t be converted to $: instrument &quot;{d.instrument}&quot; isn&apos;t in instruments.yaml</div>
          )}
        </div>
      </Panel>

      <Panel title="metrics" actions={<Toggle checked={autoMetrics} onChange={setAutoMetrics} label="auto-compute from trades" />}>
        <div className="mb-2 text-xs text-v-cmt">
          {lang.comment} leave blank to use the computed value (shown as placeholder); type a number to override. Percentages as decimals (0.45 = 45%).
        </div>
        <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-5">
          {config.metrics.map((m) => (
            <Field key={m.key} label={m.key} type={m.format}>
              <Input
                type="number"
                step="any"
                value={d.metrics?.[m.key] ?? ""}
                placeholder={autoMetrics && computed[m.key] !== undefined && computed[m.key] !== null ? formatMetric(fmt, m, computed[m.key]) : "—"}
                onChange={(e) => set("metrics", { ...(d.metrics ?? {}), [m.key]: e.target.value === "" ? null : Number(e.target.value) })}
              />
            </Field>
          ))}
        </div>
      </Panel>

      {config.customFields.experiments.length > 0 && (
        <Panel title="custom fields">
          <CustomFieldsForm resource="experiments" value={d.custom ?? {}} onChange={(v) => set("custom", v)} />
        </Panel>
      )}

      <MarkdownEditor value={d.notes_md ?? ""} onChange={(v) => set("notes_md", v)} onSave={submit} draftKey={draftKey} filename="RUN_NOTES.md" minHeight={200} />

      <div className="flex justify-end gap-2">
        {onCancel && <Btn variant="ghost" onClick={onCancel}>{say(":q! discard", "cancel")}</Btn>}
        <Btn variant="primary" disabled={busy} onClick={submit}>{busy ? say("writing…", "saving…") : say(`:w ${submitLabel}`, submitLabel)}</Btn>
      </div>
    </div>
  );
}
