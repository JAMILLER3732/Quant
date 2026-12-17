"use client";

import { useState } from "react";
import { useFetch } from "@/lib/vault/client";
import type { MemberLite, Strategy } from "@/lib/vault/types";
import { LivePreview } from "../CodeView";
import MarkdownEditor from "../MarkdownEditor";
import { CustomFieldsForm, missingRequired, ParamsEditor } from "../parts";
import { useVault } from "../VaultContext";
import { Btn, Combo, Field, Input, Panel, Select, TagInput, Textarea, Toggle, useSay } from "../ui";

export type StrategyDraft = Partial<Strategy>;

export const EMPTY_STRATEGY: StrategyDraft = {
  name: "", summary: "", hypothesis: "", stage: "idea", status: "active", priority: 2, style: "", instruments: [],
  timeframe: "", session: "", entry_rules: "", exit_rules: "", risk_rules: "", notes_md: "", params: {},
  repo_url: "", version: "v0.1.0", tags: [], custom: {}, pinned: false,
};

export default function StrategyForm({
  initial,
  onSubmit,
  onCancel,
  submitLabel = "save",
  draftKey,
}: {
  initial: StrategyDraft;
  onSubmit: (d: StrategyDraft) => Promise<void>;
  onCancel?: () => void;
  submitLabel?: string;
  draftKey?: string;
}) {
  const { config, toast } = useVault();
  const say = useSay();
  const members = useFetch<{ members: MemberLite[] }>("members");
  const [d, setD] = useState<StrategyDraft>({ ...EMPTY_STRATEGY, ...initial });
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof StrategyDraft>(k: K, v: StrategyDraft[K]) => setD((x) => ({ ...x, [k]: v }));

  const submit = async () => {
    if (!d.name?.trim()) return toast("name is required", "err");
    const miss = missingRequired(config.customFields.strategies, d.custom ?? {});
    if (miss) return toast(miss, "err");
    setBusy(true);
    try {
      await onSubmit(d);
      if (draftKey) localStorage.removeItem(`vault-draft:${draftKey}`);
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), "err");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      onKeyDown={(e) => {
        if ((e.metaKey || e.ctrlKey) && e.key === "s") {
          e.preventDefault();
          submit();
        }
      }}
    >
      <Panel title={say("definition", "The basics")}>
        <div className="grid gap-v md:grid-cols-6">
          <Field label="name" type="str" className="md:col-span-4">
            <Input value={d.name} onChange={(e) => set("name", e.target.value)} placeholder="ES Opening Range Breakout" autoFocus />
          </Field>
          <Field label="version" type="semver" className="md:col-span-2">
            <Input value={d.version} onChange={(e) => set("version", e.target.value)} />
          </Field>
          <Field label="summary" type="docstring" className="md:col-span-6">
            <Input value={d.summary} onChange={(e) => set("summary", e.target.value)} placeholder="one-line description of what the algo does" />
          </Field>
          <Field label="stage" type="Stage" className="md:col-span-2">
            <Select value={d.stage ?? "idea"} onChange={(v) => set("stage", v)} options={config.stages.map((s) => ({ value: s.id, label: s.label }))} />
          </Field>
          <Field label="status" type="Status" className="md:col-span-2">
            <Select value={d.status ?? "active"} onChange={(v) => set("status", v)} options={config.statuses} />
          </Field>
          <Field label="priority" type="P0..P3" className="md:col-span-2">
            <Select value={String(d.priority ?? 2)} onChange={(v) => set("priority", Number(v))} options={[0, 1, 2, 3].map((p) => ({ value: String(p), label: `P${p}${p === 0 ? " — critical" : p === 3 ? " — someday" : ""}` }))} />
          </Field>
          <Field label="style" type="str" className="md:col-span-2">
            <Combo id="styles" value={d.style ?? ""} onChange={(v) => set("style", v)} options={config.styles} />
          </Field>
          <Field label="timeframe" type="str" className="md:col-span-2">
            <Combo id="tfs" value={d.timeframe ?? ""} onChange={(v) => set("timeframe", v)} options={config.timeframes} />
          </Field>
          <Field label="session" type="str" className="md:col-span-2">
            <Combo id="sessions" value={d.session ?? ""} onChange={(v) => set("session", v)} options={config.sessions} />
          </Field>
          <Field label="instruments" type="list[Symbol]" className="md:col-span-3">
            <TagInput value={d.instruments ?? []} onChange={(v) => set("instruments", v.map((x) => x.toUpperCase()))} suggestions={config.instruments.map((i) => i.symbol)} placeholder="ES, NQ, CL…" />
          </Field>
          <Field label="owner" type="Member" className="md:col-span-3">
            <Select
              value={d.owner_id ? String(d.owner_id) : ""}
              onChange={(v) => set("owner_id", v ? Number(v) : null)}
              placeholder="— unassigned —"
              options={(members.data?.members ?? []).filter((m) => !m.disabled).map((m) => ({ value: String(m.id), label: m.display_name || m.username }))}
            />
          </Field>
          <Field label="tags" type="list[str]" className="md:col-span-4">
            <TagInput value={d.tags ?? []} onChange={(v) => set("tags", v)} suggestions={config.tags.map((t) => t.name)} />
          </Field>
          <Field label="repo_url" type="url" className="md:col-span-2">
            <Input value={d.repo_url} onChange={(e) => set("repo_url", e.target.value)} placeholder="https://github.com/…" />
          </Field>
          <div className="md:col-span-6">
            <Toggle checked={!!d.pinned} onChange={(v) => set("pinned", v)} label="★ pin to dashboard / top of lists" />
          </div>
        </div>
      </Panel>

      <Panel title={say("thesis & rules", "The idea & the rules — just write normally, it turns into code below")}>
        <div className="grid gap-v md:grid-cols-2">
          <Field label="hypothesis" type="str" hint="the falsifiable claim + why the edge should exist" className="md:col-span-2">
            <Textarea rows={3} value={d.hypothesis} onChange={(e) => set("hypothesis", e.target.value)} placeholder="Big moves in the first 30 minutes tend to keep going because overnight orders pile in at the open." />
            <LivePreview text={d.hypothesis ?? ""} kind="doc" />
          </Field>
          <Field label="entry_rules" type="fn">
            <Textarea rows={5} value={d.entry_rules} onChange={(e) => set("entry_rules", e.target.value)} placeholder={"Buy when price breaks above the opening range high\nOnly trade between 9:30 and 11:00\nDon't trade if ATR is below 5 points"} />
            <LivePreview text={d.entry_rules ?? ""} />
          </Field>
          <Field label="exit_rules" type="fn">
            <Textarea rows={5} value={d.exit_rules} onChange={(e) => set("exit_rules", e.target.value)} placeholder={"Stop at 10 ticks\nTarget 2R\nMove stop to break even after 1R\nBe flat by 3:55pm"} />
            <LivePreview text={d.exit_rules ?? ""} />
          </Field>
          <Field label="risk_rules" type="fn" className="md:col-span-2">
            <Textarea rows={3} value={d.risk_rules} onChange={(e) => set("risk_rules", e.target.value)} placeholder={"Risk 1% per trade\nMax 3 trades a day\nMax daily loss $1,500"} />
            <LivePreview text={d.risk_rules ?? ""} />
          </Field>
        </div>
      </Panel>

      <Panel title={say("parameters", "Settings / numbers to tune")}>
        <ParamsEditor value={(d.params as Record<string, unknown>) ?? {}} onChange={(v) => set("params", v)} />
      </Panel>

      {config.customFields.strategies.length > 0 && (
        <Panel title="custom fields">
          <CustomFieldsForm resource="strategies" value={d.custom ?? {}} onChange={(v) => set("custom", v)} />
        </Panel>
      )}

      <MarkdownEditor value={d.notes_md ?? ""} onChange={(v) => set("notes_md", v)} onSave={submit} filename="NOTES.md" draftKey={draftKey} minHeight={220} />

      <div className="flex justify-end gap-2">
        {onCancel && (
          <Btn type="button" variant="ghost" onClick={onCancel}>
            {say(":q! discard", "cancel")}
          </Btn>
        )}
        <Btn type="submit" variant="primary" disabled={busy}>
          {busy ? say("writing…", "saving…") : say(`:w ${submitLabel}`, submitLabel)}
        </Btn>
      </div>
    </form>
  );
}
