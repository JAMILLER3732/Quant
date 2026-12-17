"use client";

import { useState } from "react";
import type { Dataset } from "@/lib/vault/types";
import MarkdownEditor from "../MarkdownEditor";
import { CustomFieldsForm, missingRequired } from "../parts";
import { useVault } from "../VaultContext";
import { DATA_KINDS } from "@/lib/vault/barsparse";
import { Btn, Combo, Field, Input, Panel, Select, TagInput, useSay } from "../ui";

export type DatasetDraft = Partial<Dataset>;

export default function DatasetForm({ initial, onSubmit, onCancel, submitLabel = "save" }: { initial: DatasetDraft; onSubmit: (d: DatasetDraft) => Promise<void>; onCancel?: () => void; submitLabel?: string }) {
  const { config, toast } = useVault();
  const say = useSay();
  const [d, setD] = useState<DatasetDraft>({ name: "", data_kind: "ohlcv", vendor: "", symbols: [], bar_type: "", resolution: "", roll_method: "", adjustment: "", session: "", timezone: "America/Chicago", location: "", quality_notes: "", tags: [], custom: {}, ...initial });
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof DatasetDraft>(k: K, v: DatasetDraft[K]) => setD((x) => ({ ...x, [k]: v }));
  const submit = async () => {
    if (!d.name?.trim()) return toast("name is required", "err");
    const miss = missingRequired(config.customFields.datasets, d.custom ?? {});
    if (miss) return toast(miss, "err");
    setBusy(true);
    try {
      await onSubmit(d);
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), "err");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-4">
      <Panel title="dataset spec">
        <div className="grid gap-v md:grid-cols-6">
          <Field label="data_kind" type="enum" className="md:col-span-2" hint={DATA_KINDS.find((k) => k.id === d.data_kind)?.desc}>
            <Select value={d.data_kind ?? "ohlcv"} onChange={(v) => set("data_kind", v)} options={DATA_KINDS.map((k) => ({ value: k.id, label: k.label }))} />
          </Field>
          <Field label="name" type="str" className="md:col-span-4"><Input value={d.name} onChange={(e) => set("name", e.target.value)} placeholder="ES 1-min RTH back-adjusted 2010–2024" autoFocus /></Field>
          <Field label="vendor" type="str" className="md:col-span-2"><Combo id="ds-vendor" value={d.vendor ?? ""} onChange={(v) => set("vendor", v)} options={config.vendors} /></Field>
          <Field label="symbols" type="list[Symbol]" className="md:col-span-3"><TagInput value={d.symbols ?? []} onChange={(v) => set("symbols", v.map((x) => x.toUpperCase()))} suggestions={config.instruments.map((i) => i.symbol)} /></Field>
          <Field label="bar_type" type="str" className="md:col-span-1"><Combo id="ds-bar" value={d.bar_type ?? ""} onChange={(v) => set("bar_type", v)} options={config.barTypes} /></Field>
          <Field label="resolution" type="str" className="md:col-span-2"><Combo id="ds-res" value={d.resolution ?? ""} onChange={(v) => set("resolution", v)} options={config.timeframes} /></Field>
          <Field label="roll_method" type="str" className="md:col-span-3"><Combo id="ds-roll" value={d.roll_method ?? ""} onChange={(v) => set("roll_method", v)} options={config.rollMethods} /></Field>
          <Field label="adjustment" type="str" className="md:col-span-3"><Combo id="ds-adj" value={d.adjustment ?? ""} onChange={(v) => set("adjustment", v)} options={config.adjustments} /></Field>
          <Field label="session" type="str" className="md:col-span-2"><Combo id="ds-sess" value={d.session ?? ""} onChange={(v) => set("session", v)} options={config.sessions} /></Field>
          <Field label="timezone" type="IANA" className="md:col-span-2"><Combo id="ds-tz" value={d.timezone ?? ""} onChange={(v) => set("timezone", v)} options={["America/Chicago", "America/New_York", "UTC", "Europe/London", "Asia/Tokyo"]} /></Field>
          <Field label="start_date" type="date" className="md:col-span-1"><Input type="date" value={d.start_date ?? ""} onChange={(e) => set("start_date", e.target.value || null)} /></Field>
          <Field label="end_date" type="date" className="md:col-span-1"><Input type="date" value={d.end_date ?? ""} onChange={(e) => set("end_date", e.target.value || null)} /></Field>
          <Field label="location" type="uri" className="md:col-span-4" hint="s3://…, path on the shared drive, parquet table, DB DSN"><Input value={d.location} onChange={(e) => set("location", e.target.value)} /></Field>
          <Field label="tags" type="list[str]" className="md:col-span-2"><TagInput value={d.tags ?? []} onChange={(v) => set("tags", v)} suggestions={config.tags.map((t) => t.name)} /></Field>
        </div>
      </Panel>
      {config.customFields.datasets.length > 0 && <Panel title="custom fields"><CustomFieldsForm resource="datasets" value={d.custom ?? {}} onChange={(v) => set("custom", v)} /></Panel>}
      <MarkdownEditor value={d.quality_notes ?? ""} onChange={(v) => set("quality_notes", v)} onSave={submit} filename="DATA_QUALITY.md" minHeight={180} />
      <div className="flex justify-end gap-2">
        {onCancel && <Btn variant="ghost" onClick={onCancel}>{say(":q! discard", "cancel")}</Btn>}
        <Btn variant="primary" disabled={busy} onClick={submit}>{busy ? say("writing…", "saving…") : say(`:w ${submitLabel}`, submitLabel)}</Btn>
      </div>
    </div>
  );
}
