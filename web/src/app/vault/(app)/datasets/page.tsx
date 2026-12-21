"use client";

import Link from "next/link";
import { useState } from "react";
import { qs, useDebounced, useFetch, useTabTitle } from "@/lib/vault/client";
import type { Dataset } from "@/lib/vault/types";
import { StorageMeter } from "@/components/vault/DatasetData";
import { useVault } from "@/components/vault/VaultContext";
import { Btn, Empty, ErrorBox, Input, Loading, PageHeader, Select, Tags } from "@/components/vault/ui";

export default function DatasetsPage() {
  useTabTitle("datasets/");
  const { config, fmt, canEdit } = useVault();
  const [q, setQ] = useState("");
  const [vendor, setVendor] = useState("");
  const [symbol, setSymbol] = useState("");
  const dq = useDebounced(q);
  const { data, error, loading } = useFetch<{ items: Dataset[] }>(`r/datasets${qs({ q: dq, vendor, symbol, limit: 500 })}`);
  const items = data?.items ?? [];
  return (
    <>
      <PageHeader path={["datasets"]} title={`datasets/ (${items.length})`} sub="shared market data — any member can use or download anyone's data" actions={canEdit && <Btn variant="primary" href="/vault/datasets/new">+ register dataset</Btn>} />
      <StorageMeter />
      <div className="v-filters mb-4 grid gap-2 sm:grid-cols-4">
        <Input className="sm:col-span-2" placeholder="grep …" value={q} onChange={(e) => setQ(e.target.value)} />
        <Select value={vendor} onChange={setVendor} placeholder="vendor: *" options={config.vendors} />
        <Select value={symbol} onChange={setSymbol} placeholder="symbol: *" options={config.instruments.map((i) => i.symbol)} />
      </div>
      {error && <ErrorBox error={error} />}
      {loading && !data ? <Loading /> : items.length === 0 ? (
        <Empty cmd="ls datasets/">{canEdit && <Btn variant="primary" href="/vault/datasets/new">+ register a dataset</Btn>}</Empty>
      ) : (
        <div className="v-cards overflow-x-auto rounded-v border border-v-border">
          <table className="min-w-full text-xs">
            <thead className="bg-v-bg2 text-left text-v-muted">
              <tr>{["name", "kind", "vendor", "symbols", "stored rows", "bars", "roll / adjustment", "range", "runs", "added"].map((h) => <th key={h} className="px-3 py-1.5 font-normal">{h}</th>)}</tr>
            </thead>
            <tbody>
              {items.map((d) => (
                <tr key={d.id} className="border-t border-v-border/60 hover:bg-v-bg3">
                  <td className="px-3 py-row"><Link data-nav-row href={`/vault/datasets/${d.id}`} className="text-v-fn hover:underline">⛁ {d.name}</Link><div><Tags tags={d.tags} /></div></td>
                  <td className="px-3 py-row text-v-kw">{d.data_kind ?? "ohlcv"}</td>
                  <td className="px-3 py-row">{d.vendor || "—"}</td>
                  <td className="px-3 py-row text-v-type">{d.symbols.join(" ")}</td>
                  <td data-l="stored rows" className="px-3 py-row text-right text-v-num">{(d.stored_rows ?? 0).toLocaleString()}</td>
                  <td data-l="bars" className="px-3 py-row">{[d.bar_type, d.resolution].filter(Boolean).join(" · ") || "—"}</td>
                  <td data-l="roll" className="px-3 py-row text-v-muted">{[d.roll_method, d.adjustment].filter(Boolean).join(" / ") || "—"}</td>
                  <td data-l="range" className="px-3 py-row text-v-muted">{d.start_date || d.end_date ? `${d.start_date ?? "?"} → ${d.end_date ?? "?"}` : "—"}</td>
                  <td data-l="runs" className="px-3 py-row text-right text-v-num">{d.experiment_count}</td>
                  <td className="px-3 py-row text-v-muted">{fmt.rel(d.created_at)} · {d.author}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
