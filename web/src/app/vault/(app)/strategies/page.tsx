"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { qs, useDebounced, useFetch, useTabTitle, downloadText, toCsv } from "@/lib/vault/client";
import { fileName } from "@/lib/vault/lang";
import type { Strategy } from "@/lib/vault/types";
import { useVault } from "@/components/vault/VaultContext";
import { Btn, Chip, Empty, ErrorBox, Input, Loading, PageHeader, Select, StageBadge, Tags } from "@/components/vault/ui";

export default function StrategiesPage() {
  useTabTitle("strategies/");
  const { config, lang, prefs, fmt, canEdit } = useVault();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [stage, setStage] = useState("");
  const [status, setStatus] = useState("");
  const [tag, setTag] = useState("");
  const [instrument, setInstrument] = useState("");
  const [sort, setSort] = useState("updated_at");
  const dq = useDebounced(q);
  const { data, error, loading } = useFetch<{ items: Strategy[] }>(
    `r/strategies${qs({ q: dq, stage, status, tag, instrument, sort, dir: sort === "name" || sort === "priority" ? "asc" : "desc", limit: 500 })}`
  );
  const items = data?.items ?? [];

  return (
    <>
      <PageHeader
        path={["strategies"]}
        title={`ls strategies/ (${items.length})`}
        actions={
          <>
            <Btn size="sm" onClick={() => downloadText("strategies.csv", toCsv(items as never, ["id", "name", "stage", "status", "priority", "style", "instruments", "timeframe", "session", "version", "owner_name", "experiment_count", "best_sharpe", "tags", "updated_at"]), "text/csv")}>
              ⤓ csv
            </Btn>
            {canEdit && <Btn variant="primary" href="/vault/strategies/new">+ new strategy</Btn>}
          </>
        }
      />
      <div className="v-filters mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-6">
        <Input className="lg:col-span-2" placeholder="grep -i …" value={q} onChange={(e) => setQ(e.target.value)} />
        <Select value={stage} onChange={setStage} placeholder="stage: *" options={config.stages.map((s) => ({ value: s.id, label: s.label }))} />
        <Select value={status} onChange={setStatus} placeholder="status: *" options={config.statuses} />
        <Select value={instrument} onChange={setInstrument} placeholder="instrument: *" options={config.instruments.map((i) => i.symbol)} />
        <Select
          value={sort}
          onChange={setSort}
          options={[
            { value: "updated_at", label: "sort: last modified" },
            { value: "created_at", label: "sort: created" },
            { value: "name", label: "sort: name" },
            { value: "priority", label: "sort: priority" },
            { value: "stage", label: "sort: stage" },
          ]}
        />
      </div>
      {tag && (
        <div className="mb-3 text-xs">
          filtered by tag <Chip>#{tag}</Chip>{" "}
          <button className="text-v-muted hover:text-v-err" onClick={() => setTag("")}>clear ×</button>
        </div>
      )}
      {error && <ErrorBox error={error} />}
      {loading && !data ? (
        <Loading what="ls" />
      ) : items.length === 0 ? (
        <Empty cmd="ls strategies/">{canEdit && <Btn variant="primary" href="/vault/strategies/new">+ create the first strategy</Btn>}</Empty>
      ) : (
        <div className="v-cards overflow-x-auto rounded-v border border-v-border">
          <table className="min-w-full text-xs">
            <thead className="bg-v-bg2 text-left text-v-muted">
              <tr>
                <th className="px-3 py-1.5 font-normal">file</th>
                <th className="px-3 py-1.5 font-normal">stage</th>
                <th className="px-3 py-1.5 font-normal">P</th>
                <th className="px-3 py-1.5 font-normal">instruments</th>
                <th className="px-3 py-1.5 font-normal">tf</th>
                <th className="px-3 py-1.5 font-normal">style</th>
                <th className="px-3 py-1.5 font-normal text-right">runs</th>
                <th className="px-3 py-1.5 font-normal text-right">best sharpe</th>
                <th className="px-3 py-1.5 font-normal">owner</th>
                <th className="px-3 py-1.5 font-normal">modified</th>
              </tr>
            </thead>
            <tbody>
              {items.map((s) => (
                <tr
                  key={s.id}
                  tabIndex={0}
                  data-nav-row
                  onKeyDown={(e) => e.key === "Enter" && router.push(`/vault/strategies/${s.slug}`)}
                  className="cursor-pointer border-t border-v-border/60 hover:bg-v-bg3 focus:bg-v-sel focus:outline-none"
                  onClick={() => router.push(`/vault/strategies/${s.slug}`)}
                >
                  <td className="px-3 py-row">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {s.pinned && <span className="text-v-warn">★</span>}
                      <Link href={`/vault/strategies/${s.slug}`} className="text-v-fn hover:underline" onClick={(e) => e.stopPropagation()}>
                        {fileName(s.name, lang, prefs.naming)}
                      </Link>
                      <span className="text-v-cmt">{s.version}</span>
                      {s.status !== "active" && <Chip color="var(--v-warn)">{s.status}</Chip>}
                    </div>
                    {s.summary && <div className="mt-0.5 max-w-md truncate text-v-cmt">{lang.comment} {s.summary}</div>}
                    <div className="mt-0.5"><Tags tags={s.tags} onClick={setTag} /></div>
                  </td>
                  <td className="px-3 py-row"><StageBadge stage={s.stage} /></td>
                  <td data-l="priority" className="px-3 py-row text-v-num">P{s.priority}</td>
                  <td className="px-3 py-row text-v-type">{s.instruments.join(" ")}</td>
                  <td className="px-3 py-row">{s.timeframe}</td>
                  <td className="px-3 py-row text-v-muted">{s.style}</td>
                  <td data-l="runs" className="px-3 py-row text-right tabular-nums text-v-num">{s.experiment_count}</td>
                  <td data-l="best sharpe" className="px-3 py-row text-right tabular-nums text-v-num">{s.best_sharpe !== null ? fmt.num(s.best_sharpe, 2) : "—"}</td>
                  <td data-l="owner" className="px-3 py-row">{s.owner_name ?? "—"}</td>
                  <td className="px-3 py-row text-v-muted">{fmt.rel(s.updated_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
