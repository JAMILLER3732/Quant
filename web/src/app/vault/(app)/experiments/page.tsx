"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import clsx from "clsx";
import { downloadText, qs, toCsv, useDebounced, useFetch, useIsPhone, useTabTitle } from "@/lib/vault/client";
import type { Experiment, Strategy } from "@/lib/vault/types";
import { formatMetric, metricTone } from "@/components/vault/parts";
import { useVault } from "@/components/vault/VaultContext";
import { Btn, Empty, ErrorBox, Input, Loading, Modal, PageHeader, Select, Tags, VerdictBadge } from "@/components/vault/ui";

function Experiments() {
  useTabTitle("experiments/");
  const sp = useSearchParams();
  const router = useRouter();
  const { config, fmt, prefs, setPrefs, canEdit } = useVault();
  const [q, setQ] = useState("");
  const [strategy, setStrategy] = useState(sp.get("strategy_id") ?? "");
  const [verdict, setVerdict] = useState("");
  const [runType, setRunType] = useState("");
  const [sample, setSample] = useState("");
  const phone = useIsPhone();
  const [sortKey, setSortKey] = useState<string>("created_at");
  const [sortDir, setSortDir] = useState<1 | -1>(-1);
  const [selected, setSelected] = useState<number[]>([]);
  const [colsOpen, setColsOpen] = useState(false);
  const compareMode = sp.get("compare") === "1";
  const dq = useDebounced(q);
  const { data, error, loading } = useFetch<{ items: Experiment[] }>(
    `r/experiments${qs({ q: dq, strategy_id: strategy, verdict, run_type: runType, sample, limit: 1000, sort: "created_at" })}`
  );
  const strategies = useFetch<{ items: Strategy[] }>("r/strategies?limit=500&sort=name&dir=asc");
  const cols = prefs.experimentColumns.filter((k) => config.metrics.some((m) => m.key === k));

  const items = [...(data?.items ?? [])].sort((a, b) => {
    const get = (x: Experiment): number | string => {
      if (sortKey === "created_at") return x.created_at;
      if (sortKey === "title") return x.title.toLowerCase();
      const v = x.metrics?.[sortKey];
      return typeof v === "number" ? v : -Infinity;
    };
    const va = get(a), vb = get(b);
    return (va < vb ? -1 : va > vb ? 1 : 0) * sortDir;
  });
  const sortBy = (k: string) => {
    if (sortKey === k) setSortDir((d) => (d === 1 ? -1 : 1));
    else {
      setSortKey(k);
      setSortDir(-1);
    }
  };
  const arrow = (k: string) => (sortKey === k ? (sortDir === 1 ? " ↑" : " ↓") : "");
  const toggle = (id: number) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id].slice(-8)));

  return (
    <>
      <PageHeader
        path={["experiments"]}
        title={`experiments/ (${items.length})`}
        sub={compareMode ? "select up to 8 runs, then hit compare" : "every backtest, walk-forward, Monte Carlo, paper and live run"}
        actions={
          <>
            <Btn size="sm" onClick={() => setColsOpen(true)}>⚙ columns</Btn>
            <Btn size="sm" onClick={() => downloadText("experiments.csv", toCsv(items.map((e) => ({ id: e.id, title: e.title, strategy: e.strategy_name, run_type: e.run_type, sample: e.sample, verdict: e.verdict, instrument: e.instrument, timeframe: e.timeframe, period_start: e.period_start, period_end: e.period_end, code_ref: e.code_ref, ...e.metrics, created_at: e.created_at }))), "text/csv")}>⤓ csv</Btn>
            <Btn size="sm" disabled={selected.length < 2} onClick={() => router.push(`/vault/experiments/compare?ids=${selected.join(",")}`)}>⇄ compare ({selected.length})</Btn>
            {canEdit && <Btn variant="primary" href={`/vault/experiments/new${strategy ? `?strategy=${strategy}` : ""}`}>+ log run</Btn>}
          </>
        }
      />
      <div className="v-filters mb-4 grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <Input className="lg:col-span-2" placeholder="grep …" value={q} onChange={(e) => setQ(e.target.value)} />
        <Select value={strategy} onChange={setStrategy} placeholder="strategy: *" options={[{ value: "none", label: "(unlinked)" }, ...(strategies.data?.items ?? []).map((s) => ({ value: String(s.id), label: s.name }))]} />
        <Select value={verdict} onChange={setVerdict} placeholder="verdict: *" options={config.verdicts.map((v) => ({ value: v.id, label: v.label }))} />
        <Select value={runType} onChange={setRunType} placeholder="type: *" options={config.runTypes} />
        <Select value={sample} onChange={setSample} placeholder="sample: *" options={config.samples} />
        {/* column headings do the sorting on a wide screen; phones show cards without them */}
        {phone && (
          <Select
            value={`${sortKey}:${sortDir}`}
            onChange={(v) => {
              const i = v.lastIndexOf(":");
              setSortKey(v.slice(0, i));
              setSortDir(v.slice(i + 1) === "1" ? 1 : -1);
            }}
            options={[
              { value: "created_at:-1", label: "sort: newest" },
              { value: "created_at:1", label: "sort: oldest" },
              { value: "title:1", label: "sort: name" },
              ...cols.flatMap((k) => {
                const l = config.metrics.find((m) => m.key === k)?.label ?? k;
                return [{ value: `${k}:-1`, label: `sort: ${l} ↓` }, { value: `${k}:1`, label: `sort: ${l} ↑` }];
              }),
            ]}
          />
        )}
      </div>
      {error && <ErrorBox error={error} />}
      {loading && !data ? (
        <Loading what="ls" />
      ) : items.length === 0 ? (
        <Empty cmd="ls experiments/">{canEdit && <Btn variant="primary" href="/vault/experiments/new">+ log your first run</Btn>}</Empty>
      ) : (
        <div className="v-cards v-cards-check overflow-x-auto rounded-v border border-v-border">
          <table className="min-w-full text-xs">
            <thead className="bg-v-bg2 text-left text-v-muted">
              <tr>
                <th className="w-6 px-2 py-1.5" />
                <th className="cursor-pointer px-3 py-1.5 font-normal hover:text-v-fg" onClick={() => sortBy("title")}>run{arrow("title")}</th>
                <th className="px-3 py-1.5 font-normal">strategy</th>
                <th className="px-3 py-1.5 font-normal">type · sample</th>
                <th className="px-3 py-1.5 font-normal">verdict</th>
                {cols.map((k) => (
                  <th key={k} className="cursor-pointer px-3 py-1.5 text-right font-normal hover:text-v-fg" onClick={() => sortBy(k)}>
                    {config.metrics.find((m) => m.key === k)?.label}{arrow(k)}
                  </th>
                ))}
                <th className="cursor-pointer px-3 py-1.5 font-normal hover:text-v-fg" onClick={() => sortBy("created_at")}>logged{arrow("created_at")}</th>
              </tr>
            </thead>
            <tbody>
              {items.map((e) => (
                <tr key={e.id} className={clsx("border-t border-v-border/60 hover:bg-v-bg3", selected.includes(e.id) && "bg-v-sel/50")}>
                  <td className="px-2 py-row">
                    <input type="checkbox" checked={selected.includes(e.id)} aria-label={`Select run ${e.id}`} onChange={() => toggle(e.id)} style={{ accentColor: "var(--v-accent)" }} />
                  </td>
                  <td className="px-3 py-row">
                    <Link href={`/vault/experiments/${e.id}`} data-nav-row className="text-v-fn hover:underline focus:underline focus:outline-none">#{e.id} {e.title}</Link>
                    <div className="flex flex-wrap items-center gap-1 text-v-cmt">
                      {e.instrument && <span className="text-v-type">{e.instrument}</span>}
                      {e.timeframe && <span>{e.timeframe}</span>}
                      {(e.period_start || e.period_end) && <span>{e.period_start?.slice(0, 7)}→{e.period_end?.slice(0, 7)}</span>}
                      {e.code_ref && <span>@{e.code_ref.slice(0, 8)}</span>}
                      {e.trade_count > 0 && <span>· {e.trade_count} trades</span>}
                      <Tags tags={e.tags} />
                    </div>
                  </td>
                  <td data-l="strategy" className="px-3 py-row">{e.strategy_name ? <Link className="hover:underline" href={`/vault/strategies/${e.strategy_slug}`}>{e.strategy_name}</Link> : <span className="text-v-cmt">—</span>}</td>
                  <td className="px-3 py-row text-v-muted">{e.run_type} · {e.sample}</td>
                  <td className="px-3 py-row"><VerdictBadge verdict={e.verdict} /></td>
                  {cols.map((k) => {
                    const def = config.metrics.find((m) => m.key === k);
                    return <td key={k} data-l={def?.label} className={`px-3 py-row text-right tabular-nums ${metricTone(def, e.metrics?.[k]) ?? "text-v-num"}`}>{formatMetric(fmt, def, e.metrics?.[k])}</td>;
                  })}
                  <td className="px-3 py-row text-v-muted">{fmt.rel(e.created_at)} <span className="text-v-cmt">· {e.author}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {colsOpen && (
        <Modal title="columns.json — choose metric columns" onClose={() => setColsOpen(false)}>
          <div className="grid gap-1 sm:grid-cols-2">
            {config.metrics.map((m) => {
              const on = prefs.experimentColumns.includes(m.key);
              return (
                <label key={m.key} className="v-line flex cursor-pointer items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={on}
                    style={{ accentColor: "var(--v-accent)" }}
                    onChange={() => setPrefs({ experimentColumns: on ? prefs.experimentColumns.filter((k) => k !== m.key) : [...prefs.experimentColumns, m.key] })}
                  />
                  {m.label} <span className="text-v-cmt">({m.key})</span>
                </label>
              );
            })}
          </div>
        </Modal>
      )}
    </>
  );
}

export default function Page() {
  return (
    <Suspense>
      <Experiments />
    </Suspense>
  );
}
