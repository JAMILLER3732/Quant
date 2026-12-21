"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { api, downloadText, emitChange, toCsv, useFetch, useTabTitle } from "@/lib/vault/client";
import { computeMetrics, equityCurve, histogram, monteCarlo } from "@/lib/vault/metrics";
import type { Entry, Experiment } from "@/lib/vault/types";
import ExperimentForm from "@/components/vault/forms/ExperimentForm";
import { Histogram, LineChart } from "@/components/vault/Charts";
import { PlainAsCode } from "@/components/vault/CodeView";
import { Comments, CustomFieldsView, formatMetric, metricTone, ParamsView } from "@/components/vault/parts";
import { useVault } from "@/components/vault/VaultContext";
import { Btn, Chip, CodeLines, Cmt, ErrorBox, K, KindBadge, Loading, N, P, PageHeader, Panel, S, Select, Stat, TabBar, Tags, VerdictBadge, useSay } from "@/components/vault/ui";

type TabId = "results" | "trades" | "robustness" | "notes";

export default function ExperimentPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { config, fmt, toast, confirm, copy, canEdit, me, isAdmin, lang } = useVault();
  const say = useSay();
  const { data, error, setData } = useFetch<{ item: Experiment }>(`r/experiments/${id}`);
  const notes = useFetch<{ items: Entry[] }>(`r/entries?experiment_id=${id}`);
  const [editing, setEditing] = useState(false);
  const [tab, setTab] = useState<TabId>("results");
  const [page, setPage] = useState(0);
  const e = data?.item;
  useTabTitle(e ? `run_${String(e.id).padStart(4, "0")}.json` : null);

  const trades = useMemo(() => e?.trades ?? [], [e]);
  const curve = useMemo(() => equityCurve(trades, 0), [trades]);
  const mc = useMemo(() => monteCarlo(trades.map((t) => t.pnl), 2000), [trades]);
  const sides = useMemo(() => {
    const groups = new Map<string, typeof trades>();
    for (const t of trades) {
      if (!t.side) continue;
      const s = /^(l|long|buy|b)/i.test(t.side) ? "long" : /^(s|short|sell)/i.test(t.side) ? "short" : t.side.toLowerCase();
      groups.set(s, [...(groups.get(s) ?? []), t]);
    }
    return [...groups.entries()].map(([side, ts]) => ({ side, m: computeMetrics(ts) }));
  }, [trades]);
  const monthly = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of trades) {
      if (!t.t) continue;
      const d = new Date(t.t);
      if (isNaN(d.getTime())) continue;
      const k = `${d.getFullYear()}-${d.getMonth()}`;
      m.set(k, (m.get(k) ?? 0) + t.pnl);
    }
    const years = [...new Set([...m.keys()].map((k) => Number(k.split("-")[0])))].sort();
    return { m, years };
  }, [trades]);

  if (error) return <ErrorBox error={error} />;
  if (!e) return <Loading what="load_run" />;

  if (editing)
    return (
      <>
        <PageHeader path={["experiments", String(e.id), "edit"]} title={`vim run_${e.id}.json`} />
        <ExperimentForm
          initial={e}
          draftKey={`exp:${e.id}`}
          onCancel={() => setEditing(false)}
          onSubmit={async (d) => {
            const r = await api<{ item: Experiment }>(`r/experiments/${e.id}`, { method: "PATCH", body: d });
            setData({ item: r.item });
            setEditing(false);
            emitChange();
            toast("saved");
          }}
        />
      </>
    );

  const metric = (k: string) => config.metrics.find((m) => m.key === k);
  const shown = config.metrics.filter((m) => e.metrics?.[m.key] !== undefined && e.metrics?.[m.key] !== null);
  const extraKeys = Object.keys(e.metrics ?? {}).filter((k) => !config.metrics.some((m) => m.key === k));
  const PAGE = 100;
  const maxAbs = Math.max(1, ...[...monthly.m.values()].map(Math.abs));

  const cfgLine = (k: string, val: React.ReactNode, last = false) => (
    <span>
      {"  "}<S>&quot;{k}&quot;</S><P>: </P>{val}{!last && <P>,</P>}
    </span>
  );
  const str = (v: string | null | undefined) => (v ? <S>&quot;{v}&quot;</S> : <K>null</K>);

  return (
    <>
      <PageHeader
        path={["experiments", String(e.id)]}
        title={<span className="flex flex-wrap items-center gap-2">#{e.id} {e.title} <VerdictBadge verdict={e.verdict} /></span>}
        sub={<Tags tags={e.tags} />}
        actions={
          <>
            {canEdit && (
              <div className="w-48">
                <Select
                  value={e.verdict}
                  onChange={async (v) => {
                    const r = await api<{ item: Experiment }>(`r/experiments/${e.id}`, { method: "PATCH", body: { verdict: v } });
                    setData({ item: r.item });
                    toast(`verdict → ${v}`);
                  }}
                  options={config.verdicts.map((x) => ({ value: x.id, label: `verdict: ${x.label}` }))}
                />
              </div>
            )}
            {canEdit && <Btn size="sm" onClick={() => setEditing(true)}>✎ edit</Btn>}
            {canEdit && <Btn size="sm" href={`/vault/experiments/new?clone=${e.id}`}>⎘ clone</Btn>}
            {canEdit && <Btn size="sm" href={`/vault/journal/new?kind=experiment&experiment=${e.id}${e.strategy_id ? `&strategy=${e.strategy_id}` : ""}`}>+ note</Btn>}
            <Btn size="sm" onClick={() => downloadText(`run_${e.id}_trades.csv`, toCsv(trades as never, ["t", "side", "sym", "pnl"]), "text/csv")} disabled={!trades.length}>⤓ trades</Btn>
            {(e.created_by === me.id || isAdmin) && (
              <Btn size="sm" variant="danger" onClick={async () => {
                if (!(await confirm(say(`rm experiments/run_${e.id}.json?`, `Delete test run "${e.title}"?`)))) return;
                await api(`r/experiments/${e.id}`, { method: "DELETE" });
                emitChange();
                router.push("/vault/experiments");
              }}>{say("rm", "delete")}</Btn>
            )}
          </>
        }
      />

      <div className="grid gap-v xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-4">
          <TabBar<TabId>
            value={tab}
            onChange={setTab}
            tabs={[
              { id: "results", label: "results" },
              { id: "trades", label: `trades (${trades.length})` },
              { id: "robustness", label: "robustness" },
              { id: "notes", label: `notes & review (${e.comment_count})` },
            ]}
          />

          {tab === "results" && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-v sm:grid-cols-3 lg:grid-cols-6">
                {["net_pnl", "trades", "win_rate", "profit_factor", "sharpe", "max_drawdown"].map((k) => {
                  const def = metric(k);
                  const v = e.metrics?.[k];
                  const tone = metricTone(def, v);
                  return <Stat key={k} label={def?.label ?? k} value={formatMetric(fmt, def, v)} tone={tone === "text-v-ok" ? "ok" : tone === "text-v-err" ? "err" : tone === "text-v-warn" ? "warn" : undefined} />;
                })}
              </div>
              {trades.length > 1 ? (
                <Panel title="equity & drawdown" actions={<span className="text-v-muted">cumulative P&L by trade</span>}>
                  <LineChart series={[{ name: "equity", color: "var(--v-accent)", values: curve.equity }]} drawdown={curve.drawdown} height={320} />
                </Panel>
              ) : (
                <Panel title="equity & drawdown">
                  <div className="text-xs text-v-cmt">{lang.comment} no trade log attached — edit the run and paste trades to get charts, distribution & Monte Carlo.</div>
                </Panel>
              )}
              <Panel title="all metrics">
                {shown.length === 0 && extraKeys.length === 0 ? (
                  <div className="text-xs text-v-cmt">{lang.comment} no metrics recorded</div>
                ) : (
                  <div className="grid gap-x-6 gap-y-1 text-xs sm:grid-cols-2 lg:grid-cols-3">
                    {shown.map((m) => (
                      <div key={m.key} className="flex justify-between gap-2 border-b border-v-border/40 py-0.5">
                        <span className="text-v-muted">{m.label}</span>
                        <span className={`tabular-nums ${metricTone(m, e.metrics[m.key]) ?? "text-v-num"}`}>{formatMetric(fmt, m, e.metrics[m.key])}</span>
                      </div>
                    ))}
                    {extraKeys.map((k) => (
                      <div key={k} className="flex justify-between gap-2 border-b border-v-border/40 py-0.5">
                        <span className="text-v-muted">{k}</span>
                        <span className="tabular-nums text-v-num">{String(e.metrics[k])}</span>
                      </div>
                    ))}
                  </div>
                )}
              </Panel>
              {sides.length > 0 && (
                <Panel title="long vs short">
                  <div className="overflow-x-auto"><table className="v-nowrap w-full text-xs">
                    <thead className="text-left text-v-muted">
                      <tr>
                        <th className="py-1 font-normal">side</th>
                        {["trades", "net_pnl", "win_rate", "profit_factor", "avg_trade", "max_drawdown"].map((k) => <th key={k} className="py-1 text-right font-normal">{metric(k)?.label}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {sides.map(({ side, m }) => (
                        <tr key={side} className="border-t border-v-border/50">
                          <td className="py-row text-v-type">{side}</td>
                          {["trades", "net_pnl", "win_rate", "profit_factor", "avg_trade", "max_drawdown"].map((k) => (
                            <td key={k} className={`py-row text-right tabular-nums ${metricTone(metric(k), m[k]) ?? "text-v-num"}`}>{formatMetric(fmt, metric(k), m[k])}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table></div>
                </Panel>
              )}
              {monthly.years.length > 0 && (
                <Panel title="monthly P&L heatmap">
                  <div className="overflow-x-auto">
                    <table className="text-[11px]">
                      <thead>
                        <tr className="text-v-muted">
                          <th className="pr-2 text-left font-normal">year</th>
                          {["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"].map((m, i) => <th key={i} className="w-14 font-normal">{m}</th>)}
                          <th className="pl-2 text-right font-normal">total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {monthly.years.map((y) => {
                          let tot = 0;
                          return (
                            <tr key={y}>
                              <td className="pr-2 text-v-num">{y}</td>
                              {Array.from({ length: 12 }, (_, mo) => {
                                const v = monthly.m.get(`${y}-${mo}`);
                                if (v !== undefined) tot += v;
                                const a = v === undefined ? 0 : Math.min(1, Math.abs(v) / maxAbs);
                                return (
                                  <td key={mo} className="p-0.5">
                                    <div
                                      className="rounded-v px-1 py-1 text-center tabular-nums"
                                      title={v !== undefined ? fmt.money(v) : "no trades"}
                                      style={{ background: v === undefined ? "var(--v-bg3)" : `color-mix(in srgb, var(--v-${v >= 0 ? "ok" : "err"}) ${15 + a * 60}%, transparent)` }}
                                    >
                                      {v === undefined ? "·" : Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(1)}k` : v.toFixed(0)}
                                    </div>
                                  </td>
                                );
                              })}
                              <td className={`pl-2 text-right tabular-nums ${tot >= 0 ? "text-v-ok" : "text-v-err"}`}>{fmt.money(tot)}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </Panel>
              )}
            </div>
          )}

          {tab === "trades" && (
            <Panel title="trades" actions={trades.length > PAGE && (
              <span className="flex items-center gap-2">
                <Btn size="sm" disabled={page === 0} onClick={() => setPage(page - 1)}>‹</Btn>
                <span className="text-v-muted">{page * PAGE + 1}–{Math.min(trades.length, (page + 1) * PAGE)} / {trades.length}</span>
                <Btn size="sm" disabled={(page + 1) * PAGE >= trades.length} onClick={() => setPage(page + 1)}>›</Btn>
              </span>
            )}>
              {trades.length === 0 ? (
                <div className="text-xs text-v-cmt">{lang.comment} no trades</div>
              ) : (
                <div className="overflow-x-auto"><table className="v-nowrap w-full text-xs">
                  <thead className="text-left text-v-muted">
                    <tr><th className="py-1 font-normal">#</th><th className="font-normal">time</th><th className="font-normal">side</th><th className="font-normal">symbol</th><th className="text-right font-normal">pnl</th><th className="text-right font-normal">equity</th><th className="text-right font-normal">dd</th></tr>
                  </thead>
                  <tbody>
                    {trades.slice(page * PAGE, (page + 1) * PAGE).map((t, i) => {
                      const idx = page * PAGE + i;
                      return (
                        <tr key={idx} className="border-t border-v-border/40">
                          <td className="py-0.5 text-v-cmt tabular-nums">{idx + 1}</td>
                          <td className="text-v-muted">{t.t ?? "—"}</td>
                          <td className="text-v-type">{t.side ?? ""}</td>
                          <td>{t.sym ?? ""}</td>
                          <td className={`text-right tabular-nums ${t.pnl >= 0 ? "text-v-ok" : "text-v-err"}`}>{fmt.money(t.pnl, 2)}</td>
                          <td className="text-right tabular-nums text-v-num">{fmt.money(curve.equity[idx])}</td>
                          <td className="text-right tabular-nums text-v-err">{curve.drawdown[idx] < 0 ? fmt.money(curve.drawdown[idx]) : ""}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table></div>
              )}
            </Panel>
          )}

          {tab === "robustness" && (
            <div className="space-y-4">
              <Panel title="trade P&L distribution">
                {trades.length ? <Histogram bins={histogram(trades.map((t) => t.pnl), 30)} /> : <div className="text-xs text-v-cmt">{lang.comment} needs a trade log</div>}
              </Panel>
              <Panel title={`Monte Carlo — bootstrap resampling of trade sequence (${mc?.runs ?? 0} runs)`}>
                {mc ? (
                  <div className="grid gap-4 md:grid-cols-2">
                    <div>
                      <div className="mb-1 text-xs text-v-muted">max drawdown at confidence</div>
                      {mc.ddPercentiles.map((p) => (
                        <div key={p.p} className="flex justify-between border-b border-v-border/40 py-0.5 text-xs">
                          <span>{(p.p * 100).toFixed(0)}% of paths better than</span>
                          <span className="tabular-nums text-v-err">{fmt.money(p.value)}</span>
                        </div>
                      ))}
                      <div className="mt-2 text-xs text-v-muted">
                        historical max DD: <span className="text-v-err">{fmt.money(Math.min(0, ...curve.drawdown))}</span>
                      </div>
                    </div>
                    <div>
                      <div className="mb-1 text-xs text-v-muted">terminal net P&L percentiles</div>
                      {mc.netPercentiles.map((p) => (
                        <div key={p.p} className="flex justify-between border-b border-v-border/40 py-0.5 text-xs">
                          <span>P{(p.p * 100).toFixed(0)}</span>
                          <span className={`tabular-nums ${p.value >= 0 ? "text-v-ok" : "text-v-err"}`}>{fmt.money(p.value)}</span>
                        </div>
                      ))}
                      <div className="mt-2 text-xs">
                        P(net &lt; 0) = <span className={mc.probLoss > 0.1 ? "text-v-err" : "text-v-ok"}>{fmt.pct(mc.probLoss)}</span>
                      </div>
                    </div>
                    <div className="text-[11px] text-v-cmt md:col-span-2">
                      {lang.comment} resamples trades with replacement (seeded, reproducible). Assumes trades are i.i.d. — serial correlation / regime shifts make real drawdowns worse.
                    </div>
                  </div>
                ) : (
                  <div className="text-xs text-v-cmt">{lang.comment} needs ≥ 5 trades</div>
                )}
              </Panel>
            </div>
          )}

          {tab === "notes" && (
            <div className="space-y-4">
              <Panel file="RUN_NOTES.md"><PlainAsCode text={e.notes_md ?? ""} initial="text" empty="no notes" /></Panel>
              {(notes.data?.items.length ?? 0) > 0 && (
                <Panel title="linked journal entries">
                  {notes.data!.items.map((n) => (
                    <Link key={n.id} href={`/vault/journal/${n.id}`} className="flex items-center gap-2 py-0.5 text-xs hover:text-v-accent">
                      <KindBadge kind={n.kind} /> {n.title} <span className="ml-auto text-v-cmt">{n.author} · {fmt.rel(n.created_at)}</span>
                    </Link>
                  ))}
                </Panel>
              )}
              <Panel title="review"><Comments type="experiment" id={e.id} /></Panel>
            </div>
          )}
        </div>

        <aside className="space-y-4">
          <Panel file={`run_${String(e.id).padStart(4, "0")}.json`} bodyClass="py-2">
            <CodeLines
              lines={[
                <P key="o">{"{"}</P>,
                cfgLine("strategy", e.strategy_name ? <Link href={`/vault/strategies/${e.strategy_slug}`} className="hover:underline"><S>&quot;{e.strategy_name}&quot;</S></Link> : <K>null</K>),
                cfgLine("dataset", e.dataset_id ? <Link href={`/vault/datasets/${e.dataset_id}`} className="hover:underline"><S>&quot;{e.dataset_name}&quot;</S></Link> : <K>null</K>),
                cfgLine("run_type", str(e.run_type)),
                cfgLine("sample", str(e.sample)),
                cfgLine("status", str(e.status)),
                cfgLine("instrument", str(e.instrument)),
                cfgLine("timeframe", str(e.timeframe)),
                cfgLine("period", e.period_start || e.period_end ? <S>&quot;{e.period_start ?? "?"} → {e.period_end ?? "?"}&quot;</S> : <K>null</K>),
                cfgLine("contracts", e.contracts ? <N>{e.contracts}</N> : <K>null</K>),
                cfgLine("commission", e.commission ? <N>{e.commission}</N> : <K>null</K>),
                cfgLine("slippage_ticks", e.slippage_ticks ? <N>{e.slippage_ticks}</N> : <K>null</K>),
                cfgLine("initial_capital", e.initial_capital ? <N>{e.initial_capital}</N> : <K>null</K>),
                cfgLine("code_ref", str(e.code_ref), true),
                <P key="c">{"}"}</P>,
              ]}
            />
          </Panel>
          <Panel title="params"><ParamsView params={e.params} /></Panel>
          {Object.keys(e.custom ?? {}).length > 0 && <Panel title="custom fields"><CustomFieldsView resource="experiments" value={e.custom} /></Panel>}
          <Panel title="meta">
            <div className="space-y-1 text-xs">
              <div className="flex justify-between"><span className="text-v-muted">author</span><span>{e.author}</span></div>
              <div className="flex justify-between"><span className="text-v-muted">logged</span><span>{fmt.datetime(e.created_at)}</span></div>
              <div className="flex justify-between"><span className="text-v-muted">modified</span><span>{fmt.rel(e.updated_at)}</span></div>
              <div className="flex justify-between"><span className="text-v-muted">ref</span><button className="text-v-accent hover:underline" onClick={() => copy(`[[exp:${e.id}]]`, `copied [[exp:${e.id}]]`)}>[[exp:{e.id}]]</button></div>
            </div>
            {e.status !== "complete" && <div className="mt-2"><Chip color="var(--v-warn)">{e.status}</Chip></div>}
          </Panel>
          {e.strategy_id && <Btn size="sm" href={`/vault/experiments?strategy_id=${e.strategy_id}`}>all runs for this strategy →</Btn>}
          <div className="text-[11px] text-v-cmt"><Cmt>metrics are computed client-side from the stored trade log.</Cmt></div>
        </aside>
      </div>
    </>
  );
}
