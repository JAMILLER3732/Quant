"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { useFetch, useTabTitle } from "@/lib/vault/client";
import { equityCurve } from "@/lib/vault/metrics";
import type { Experiment } from "@/lib/vault/types";
import { LineChart, seriesColor } from "@/components/vault/Charts";
import { formatMetric } from "@/components/vault/parts";
import { useVault } from "@/components/vault/VaultContext";
import { Empty, ErrorBox, Loading, PageHeader, Panel, Toggle, VerdictBadge } from "@/components/vault/ui";

function Compare() {
  useTabTitle("diff.patch");
  const sp = useSearchParams();
  const ids = (sp.get("ids") ?? "").split(",").filter((x) => /^\d+$/.test(x));
  const { config, fmt, lang } = useVault();
  const { data, error } = useFetch<{ items: Experiment[] }>(ids.length ? `r/experiments?ids=${ids.join(",")}&full=1` : null);
  const [normalize, setNormalize] = useState(false);
  const runs = useMemo(() => {
    const m = new Map((data?.items ?? []).map((e) => [String(e.id), e]));
    return ids.map((i) => m.get(i)).filter(Boolean) as Experiment[];
  }, [data, ids]);

  const series = runs
    .filter((r) => (r.trades?.length ?? 0) > 1)
    .map((r) => {
      const eq = equityCurve(r.trades ?? []).equity;
      // normalize: x axis as % of run so different trade counts line up
      const values = normalize ? Array.from({ length: 200 }, (_, i) => eq[Math.min(eq.length - 1, Math.floor((i / 199) * (eq.length - 1)))]) : eq;
      return { name: `#${r.id} ${r.title}`, color: seriesColor(runs.indexOf(r)), values };
    });

  const paramKeys = [...new Set(runs.flatMap((r) => Object.keys(r.params ?? {})))].sort();
  const metricKeys = config.metrics.filter((m) => runs.some((r) => r.metrics?.[m.key] !== undefined && r.metrics?.[m.key] !== null));

  if (!ids.length) return <Empty cmd="git diff run_a run_b">select runs on the experiments page, then compare</Empty>;
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading what="diff" />;

  return (
    <>
      <PageHeader path={["experiments", "compare"]} title={`git diff ${runs.map((r) => `run_${r.id}`).join(" ")}`} />
      <div className="space-y-4">
        {series.length > 0 && (
          <Panel title="equity overlay" actions={<Toggle checked={normalize} onChange={setNormalize} label="align by % of run" />}>
            <LineChart series={series} height={320} xLabel={normalize ? "% of run" : "trade #"} />
          </Panel>
        )}
        <Panel title="metrics">
          <div className="overflow-x-auto">
            <table className="min-w-full text-xs">
              <thead className="text-left text-v-muted">
                <tr>
                  <th className="py-1 pr-4 font-normal">metric</th>
                  {runs.map((r, i) => (
                    <th key={r.id} className="py-1 pr-4 text-right font-normal">
                      <Link href={`/vault/experiments/${r.id}`} className="hover:underline" style={{ color: seriesColor(i) }}>#{r.id}</Link>
                      <div className="max-w-[18ch] truncate text-v-cmt">{r.title}</div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr className="border-t border-v-border/50">
                  <td className="py-row text-v-muted">strategy</td>
                  {runs.map((r) => <td key={r.id} className="py-row pr-4 text-right">{r.strategy_name ?? "—"}</td>)}
                </tr>
                <tr className="border-t border-v-border/50">
                  <td className="py-row text-v-muted">sample</td>
                  {runs.map((r) => <td key={r.id} className="py-row pr-4 text-right">{r.run_type} · {r.sample}</td>)}
                </tr>
                <tr className="border-t border-v-border/50">
                  <td className="py-row text-v-muted">verdict</td>
                  {runs.map((r) => <td key={r.id} className="py-row pr-4 text-right"><VerdictBadge verdict={r.verdict} /></td>)}
                </tr>
                {metricKeys.map((m) => {
                  const vals = runs.map((r) => (typeof r.metrics?.[m.key] === "number" ? (r.metrics[m.key] as number) : null));
                  const nums = vals.filter((v): v is number => v !== null);
                  const best = nums.length > 1 ? (m.higherIsBetter ? Math.max(...nums) : Math.min(...nums)) : null;
                  return (
                    <tr key={m.key} className="border-t border-v-border/50">
                      <td className="py-row text-v-muted">{m.label}</td>
                      {vals.map((v, i) => (
                        <td key={i} className={`py-row pr-4 text-right tabular-nums ${v !== null && v === best ? "font-bold text-v-ok" : "text-v-num"}`}>
                          {v !== null && v === best ? "▲ " : ""}{formatMetric(fmt, m, v)}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>
        <Panel title="params diff">
          {paramKeys.length === 0 ? (
            <div className="text-xs text-v-cmt">{lang.comment} no params recorded</div>
          ) : (
            <div className="overflow-x-auto"><table className="min-w-full text-xs">
              <tbody>
                {paramKeys.map((k) => {
                  const vals = runs.map((r) => JSON.stringify(r.params?.[k] ?? null));
                  const differs = new Set(vals).size > 1;
                  return (
                    <tr key={k} className="border-t border-v-border/50" style={differs ? { background: "color-mix(in srgb, var(--v-warn) 8%, transparent)" } : undefined}>
                      <td className="py-row pr-4">
                        <span className={differs ? "text-v-warn" : "text-v-cmt"}>{differs ? "~" : " "}</span> <span className="text-v-accent">{k}</span>
                      </td>
                      {vals.map((v, i) => <td key={i} className={`py-row pr-4 text-right ${differs ? "text-v-str" : "text-v-muted"}`}>{v === "null" ? "—" : v}</td>)}
                    </tr>
                  );
                })}
              </tbody>
            </table></div>
          )}
        </Panel>
      </div>
    </>
  );
}

export default function Page() {
  return (
    <Suspense>
      <Compare />
    </Suspense>
  );
}
