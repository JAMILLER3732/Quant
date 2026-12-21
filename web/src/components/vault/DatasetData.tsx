"use client";

import { useRef, useState } from "react";
import { useFetch } from "@/lib/vault/client";
import { DATA_KINDS, MAX_BARS_PER_UPLOAD, MAX_RECORDS_PER_UPLOAD } from "@/lib/vault/barsparse";
import type { Dataset } from "@/lib/vault/types";
import { LineChart } from "./Charts";
import { useVault } from "./VaultContext";
import { Btn, C, ErrorBox, Field, Input, Panel } from "./ui";

type SymRow = { symbol: string; bars?: number; records?: number; first: string; last: string; fields?: string[] };
type Summary = { bars: SymRow[]; records: SymRow[] };
type Usage = { total_bytes: number; limit_bytes: number; bars_bytes: number; records_bytes: number; bar_rows: number; record_rows: number };

export function fmtBytes(b: number) {
  if (b < 1024) return `${b} B`;
  const u = ["KB", "MB", "GB", "TB"];
  let i = -1;
  do { b /= 1024; i++; } while (b >= 1024 && i < u.length - 1);
  return `${b.toFixed(b < 10 ? 1 : 0)} ${u[i]}`;
}

/** How full the database is. */
export function StorageMeter() {
  const { data } = useFetch<Usage>("storage");
  if (!data) return null;
  const pct = Math.min(100, (data.total_bytes / data.limit_bytes) * 100);
  const tone = pct > 90 ? "var(--v-err)" : pct > 70 ? "var(--v-warn)" : "var(--v-ok)";
  return (
    <div className="mb-4 rounded-v border border-v-border p-2 text-xs" title="Database space used by the whole vault">
      <div className="mb-1 flex flex-wrap justify-between gap-2">
        <span><span className="text-v-accent">storage</span> {fmtBytes(data.total_bytes)} <span className="text-v-cmt">of ~{fmtBytes(data.limit_bytes)}</span> ({pct.toFixed(0)}%)</span>
        <span className="text-v-cmt">bars {data.bar_rows.toLocaleString()} · {fmtBytes(data.bars_bytes)} — tick/book records {data.record_rows.toLocaleString()} · {fmtBytes(data.records_bytes)}</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-v-bg2"><div className="h-full" style={{ width: `${pct}%`, background: tone }} /></div>
    </div>
  );
}

async function postChunk(url: string, csv: string) {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "text/csv" }, body: csv });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Upload failed (${res.status})`);
  return data as { stored: number; skipped: string[] };
}

/** Download every page of a symbol as one CSV file. */
async function downloadAll(base: string, filename: string, onProgress: (n: number) => void) {
  let url = `${base}&format=csv&limit=50000`;
  const parts: string[] = [];
  let rows = 0;
  for (let page = 0; page < 400; page++) {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Download failed (${res.status})`);
    const text = await res.text();
    const body = page === 0 ? text : text.slice(text.indexOf("\n") + 1);
    parts.push(body);
    rows += body.split("\n").length - (page === 0 ? 2 : 1);
    onProgress(rows);
    const next = res.headers.get("X-Next");
    if (!next) break;
    const u = new URL(base, window.location.origin);
    new URLSearchParams(next).forEach((v, k) => u.searchParams.set(k, v));
    url = `${u.pathname}${u.search}&format=csv&limit=50000`;
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(parts, { type: "text/csv" }));
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

export default function DatasetData({ d }: { d: Dataset }) {
  const { canEdit, me, isAdmin, toast, confirm, fmt } = useVault();
  const isBars = (d.data_kind ?? "ohlcv") === "ohlcv";
  const kind = isBars ? "bars" : "records";
  const base = `/api/vault/datasets/${d.id}/${kind}`;
  const sum = useFetch<Summary>(`datasets/${d.id}/bars?summary=1`);
  const rows = (isBars ? sum.data?.bars : sum.data?.records) ?? [];
  const [chartSym, setChartSym] = useState<string | null>(null);
  const sym = chartSym ?? rows[0]?.symbol ?? null;
  const chart = useFetch<{ bars: { t: string; c: number }[] }>(isBars && sym ? `datasets/${d.id}/bars?symbol=${encodeURIComponent(sym)}&order=desc&limit=3000` : null);
  const [upSym, setUpSym] = useState("");
  const [tz, setTz] = useState(d.timezone || "UTC");
  const [busy, setBusy] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const canDelete = d.created_by === me.id || isAdmin;
  const kindInfo = DATA_KINDS.find((k) => k.id === (d.data_kind ?? "ohlcv"));

  const upload = async () => {
    const file = fileRef.current?.files?.[0];
    if (!file) return toast("choose a CSV file first", "err");
    setBusy("reading file…");
    try {
      const text = await file.text();
      const lines = text.split(/\r?\n/).filter((l) => l.trim());
      const header = lines[0];
      const size = (isBars ? MAX_BARS_PER_UPLOAD : MAX_RECORDS_PER_UPLOAD) - 500;
      const q = new URLSearchParams({ timezone: tz });
      if (upSym.trim()) q.set("symbol", upSym.trim().toUpperCase());
      let stored = 0;
      const skipped: string[] = [];
      for (let i = 1; i < lines.length; i += size) {
        setBusy(`uploading ${Math.min(i + size - 1, lines.length - 1).toLocaleString()} / ${(lines.length - 1).toLocaleString()} rows…`);
        const r = await postChunk(`${base}?${q}`, [header, ...lines.slice(i, i + size)].join("\n"));
        stored += r.stored;
        skipped.push(...r.skipped);
      }
      toast(`stored ${stored.toLocaleString()} ${kind}${skipped.length ? ` — ${skipped.length} problem rows skipped` : ""}`);
      if (skipped.length) console.warn("skipped rows", skipped);
      if (fileRef.current) fileRef.current.value = "";
      sum.reload();
      chart.reload();
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), "err");
    } finally {
      setBusy(null);
    }
  };

  const closes = (chart.data?.bars ?? []).slice().reverse();

  return (
    <Panel title={`stored data — ${kindInfo?.label ?? d.data_kind}`} className="mt-4">
      <div className="space-y-4 text-xs">
        {sum.error ? <ErrorBox error={sum.error} /> : !sum.data ? <C>loading…</C> : !rows.length ? (
          <C>{`// nothing stored yet${canEdit ? " — upload a CSV below, or let Claude do it (Settings → API keys)" : ""}`}</C>
        ) : (
          <div className="overflow-x-auto"><table className="v-nowrap w-full">
            <thead className="text-left text-v-muted">
              <tr><th className="py-1">symbol</th><th>{kind}</th><th>from (UTC)</th><th>to (UTC)</th>{!isBars && <th>fields</th>}<th /></tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.symbol} className="border-t border-v-border/40 align-top">
                  <td className="py-1">
                    {isBars ? <button className={`hover:text-v-accent ${r.symbol === sym ? "text-v-accent" : ""}`} onClick={() => setChartSym(r.symbol)}>{r.symbol}</button> : r.symbol}
                  </td>
                  <td className="text-v-num">{(r.bars ?? r.records ?? 0).toLocaleString()}</td>
                  <td>{fmt.datetime(r.first)}</td>
                  <td>{fmt.datetime(r.last)}</td>
                  {!isBars && <td className="max-w-[18rem] truncate text-v-cmt" title={r.fields?.join(", ")}>{r.fields?.join(", ")}</td>}
                  <td className="space-x-1 whitespace-nowrap text-right">
                    <Btn size="sm" disabled={!!busy} onClick={async () => {
                      setBusy("downloading…");
                      try {
                        await downloadAll(`${base}?symbol=${encodeURIComponent(r.symbol)}`, `${d.name.replace(/[^\w.-]+/g, "_")}_${r.symbol}.csv`, (n) => setBusy(`downloading… ${n.toLocaleString()} rows`));
                      } catch (e) {
                        toast(e instanceof Error ? e.message : String(e), "err");
                      } finally {
                        setBusy(null);
                      }
                    }}>⤓ csv</Btn>
                    {canDelete && (
                      <Btn size="sm" variant="danger" disabled={!!busy} onClick={async () => {
                        if (!(await confirm(`Delete all ${(r.bars ?? r.records ?? 0).toLocaleString()} ${r.symbol} ${kind} from "${d.name}"?`))) return;
                        const res = await fetch(`${base}?symbol=${encodeURIComponent(r.symbol)}`, { method: "DELETE" });
                        const j = await res.json().catch(() => ({}));
                        if (!res.ok) return toast(j.error || "delete failed", "err");
                        toast(`deleted ${j.deleted.toLocaleString()} ${kind}`);
                        setChartSym(null);
                        sum.reload();
                      }}>rm</Btn>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}

        {isBars && sym && closes.length > 1 && (
          <div>
            <div className="mb-1 text-v-cmt">{`// ${sym} close, last ${closes.length.toLocaleString()} bars (${fmt.datetime(closes[0].t)} → ${fmt.datetime(closes[closes.length - 1].t)})`}</div>
            <LineChart series={[{ name: `${sym} close`, color: "var(--v-accent)", values: closes.map((b) => b.c) }]} height={220} xLabel="bar #" zeroLine={false} price />
          </div>
        )}

        {canEdit && (
          <div className="rounded-v border border-dashed border-v-border p-3">
            <div className="mb-2 text-v-muted">
              upload a CSV — {isBars
                ? "columns: time (or date + time), open, high, low, close, volume. Exports from TradingView, NinjaTrader, Sierra, Databento work as-is."
                : "needs a header and a time column (ts_event, timestamp or time); every other column is kept (e.g. action, side, price, size, order_id, sequence)."}
              {" "}Leave symbol blank to read it from the file. Timezone = the zone of timestamps that have no offset (exchange time for most platform exports). Big files are sent in pieces automatically; re-uploading the same rows overwrites them.
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <Field label="file" type="csv"><input ref={fileRef} type="file" accept=".csv,.txt,.tsv,text/csv" className="w-full max-w-full text-xs" /></Field>
              <Field label="symbol" type="str" className="w-28"><Input value={upSym} onChange={(e) => setUpSym(e.target.value)} placeholder="ES" /></Field>
              <Field label="timezone" type="IANA" className="w-52 max-w-full"><Input value={tz} onChange={(e) => setTz(e.target.value)} placeholder="America/Chicago" /></Field>
              <Btn variant="primary" disabled={!!busy} onClick={upload}>upload</Btn>
            </div>
          </div>
        )}
        {busy && <div className="text-v-warn">{busy}</div>}
      </div>
    </Panel>
  );
}
