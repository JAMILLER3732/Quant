"use client";

import { useState } from "react";
import { kindById } from "@/lib/vault/config";
import { useFetch } from "@/lib/vault/client";
import type { Entry, Experiment, Strategy } from "@/lib/vault/types";
import MarkdownEditor from "../MarkdownEditor";
import { CustomFieldsForm, missingRequired } from "../parts";
import { useVault } from "../VaultContext";
import { Btn, Field, Input, Panel, Select, TagInput, Toggle, useSay } from "../ui";

export type EntryDraft = Partial<Entry>;

export default function EntryForm({
  initial,
  onSubmit,
  onCancel,
  submitLabel = "save",
  draftKey,
}: {
  initial: EntryDraft;
  onSubmit: (d: EntryDraft) => Promise<void>;
  onCancel?: () => void;
  submitLabel?: string;
  draftKey?: string;
}) {
  const { config, toast, lang } = useVault();
  const say = useSay();
  const strategies = useFetch<{ items: Strategy[] }>("r/strategies?limit=500&sort=name&dir=asc");
  const [d, setD] = useState<EntryDraft>({ title: "", kind: "note", content_md: "", tags: [], visibility: "team", pinned: false, custom: {}, confidence: null, ...initial });
  const exps = useFetch<{ items: Experiment[] }>(d.strategy_id ? `r/experiments?strategy_id=${d.strategy_id}&limit=200` : "r/experiments?limit=100");
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof EntryDraft>(k: K, v: EntryDraft[K]) => setD((x) => ({ ...x, [k]: v }));

  const submit = async () => {
    if (!d.title?.trim()) return toast("title is required", "err");
    const miss = missingRequired(config.customFields.entries, d.custom ?? {});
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

  const kind = kindById(config, d.kind ?? "note");
  return (
    <div className="space-y-4">
      <Panel title="frontmatter">
        <div className="grid gap-v md:grid-cols-6">
          <Field label="title" type="str" className="md:col-span-6">
            <Input value={d.title} onChange={(e) => set("title", e.target.value)} placeholder="What did you learn / try / decide?" autoFocus />
          </Field>
          <Field label="kind" type="EntryKind" className="md:col-span-2">
            <Select
              value={d.kind ?? "note"}
              onChange={(v) => {
                const k = kindById(config, v);
                // Seed the template when switching kind on an empty body.
                setD((x) => ({ ...x, kind: v, content_md: !x.content_md?.trim() && k.template ? k.template : x.content_md }));
              }}
              options={config.entryKinds.map((k) => ({ value: k.id, label: `${k.icon} ${k.label}` }))}
            />
          </Field>
          <Field label="strategy" type="Strategy?" className="md:col-span-2">
            <Select
              value={d.strategy_id ? String(d.strategy_id) : ""}
              onChange={(v) => setD((x) => ({ ...x, strategy_id: v ? Number(v) : null, experiment_id: null }))}
              placeholder={`— ${lang.nil} —`}
              options={(strategies.data?.items ?? []).map((s) => ({ value: String(s.id), label: s.name }))}
            />
          </Field>
          <Field label="experiment" type="Experiment?" className="md:col-span-2">
            <Select
              value={d.experiment_id ? String(d.experiment_id) : ""}
              onChange={(v) => set("experiment_id", v ? Number(v) : null)}
              placeholder={`— ${lang.nil} —`}
              options={(exps.data?.items ?? []).map((e) => ({ value: String(e.id), label: `#${e.id} ${e.title}` }))}
            />
          </Field>
          <Field label="confidence" type="1..5" className="md:col-span-2" hint="how much do you believe this?">
            <div className="flex items-center gap-1">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => set("confidence", d.confidence === n ? null : n)}
                  className={`v-tap h-6 w-6 rounded-v border text-xs ${d.confidence && n <= d.confidence ? "border-v-accent bg-v-accent text-v-bg" : "border-v-border text-v-muted"}`}
                >
                  {n}
                </button>
              ))}
            </div>
          </Field>
          <Field label="tags" type="list[str]" className="md:col-span-4">
            <TagInput value={d.tags ?? []} onChange={(v) => set("tags", v)} suggestions={config.tags.map((t) => t.name)} />
          </Field>
          <div className="flex flex-wrap items-center gap-4 md:col-span-6">
            <Toggle checked={d.visibility === "private"} onChange={(v) => set("visibility", v ? "private" : "team")} label={d.visibility === "private" ? "🔒 private (only you)" : "👥 visible to team"} />
            <Toggle checked={!!d.pinned} onChange={(v) => set("pinned", v)} label="★ pinned" />
          </div>
        </div>
      </Panel>
      {config.customFields.entries.length > 0 && (
        <Panel title="custom fields">
          <CustomFieldsForm resource="entries" value={d.custom ?? {}} onChange={(v) => set("custom", v)} />
        </Panel>
      )}
      <MarkdownEditor
        value={d.content_md ?? ""}
        onChange={(v) => set("content_md", v)}
        onSave={submit}
        draftKey={draftKey}
        filename={`${(d.title || "untitled").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40)}.md`}
        minHeight={380}
        templates={config.entryKinds.filter((k) => k.template).map((k) => ({ label: `${k.icon} ${k.label}`, body: k.template }))}
      />
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] text-v-cmt">{kind.icon} {kind.label}</span>
        <div className="flex gap-2">
          {onCancel && <Btn variant="ghost" onClick={onCancel}>{say(":q! discard", "cancel")}</Btn>}
          <Btn variant="primary" disabled={busy} onClick={submit}>{busy ? say("writing…", "saving…") : say(`:w ${submitLabel}`, submitLabel)}</Btn>
        </div>
      </div>
    </div>
  );
}
