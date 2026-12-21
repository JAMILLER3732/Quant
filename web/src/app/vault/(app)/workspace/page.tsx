"use client";

import { useEffect, useState } from "react";
import { DEFAULT_CONFIG, type CustomField, type CustomFieldType, type Instrument, type MetricDef, type ResourceKey, type WorkspaceConfig } from "@/lib/vault/config";
import { useFetch, useTabTitle } from "@/lib/vault/client";
import { caseName } from "@/lib/vault/lang";
import type { Strategy } from "@/lib/vault/types";
import MarkdownEditor from "@/components/vault/MarkdownEditor";
import { useVault } from "@/components/vault/VaultContext";
import { Btn, Chip, Field, Input, PageHeader, Panel, Select, TabBar, Textarea, Toggle, useSay } from "@/components/vault/ui";

type TabId = "general" | "stages" | "kinds" | "verdicts" | "lists" | "instruments" | "tags" | "metrics" | "fields" | "backup";

/** Generic ordered-list editor with add / remove / reorder. */
function ListEditor<T>({ items, onChange, render, blank, addLabel = "+ add" }: { items: T[]; onChange: (v: T[]) => void; render: (item: T, set: (v: T) => void, i: number) => React.ReactNode; blank: () => T; addLabel?: string }) {
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= items.length) return;
    const a = [...items];
    [a[i], a[j]] = [a[j], a[i]];
    onChange(a);
  };
  return (
    <div className="space-y-2">
      {items.map((it, i) => (
        <div key={i} className="flex gap-2 rounded-v border border-v-border bg-v-bg p-2">
          <div className="flex flex-col gap-0.5 text-xs">
            <button className="v-hit px-1 text-v-muted hover:text-v-fg disabled:opacity-20" disabled={i === 0} onClick={() => move(i, -1)}>▲</button>
            <span className="text-center text-v-cmt">{i}</span>
            <button className="v-hit px-1 text-v-muted hover:text-v-fg disabled:opacity-20" disabled={i === items.length - 1} onClick={() => move(i, 1)}>▼</button>
          </div>
          <div className="min-w-0 flex-1">{render(it, (v) => onChange(items.map((x, j) => (j === i ? v : x))), i)}</div>
          <button className="v-tap self-start px-1 text-v-muted hover:text-v-err" title="remove" onClick={() => onChange(items.filter((_, j) => j !== i))}>✕</button>
        </div>
      ))}
      <Btn size="sm" onClick={() => onChange([...items, blank()])}>{addLabel}</Btn>
    </div>
  );
}

/** An id box: tidies to kebab-case or snake_case as you type, but lets you type the separator first. */
function IdInput({ value, style, onChange, disabled }: { value: string; style: "kebab" | "snake"; onChange: (v: string) => void; disabled?: boolean }) {
  const [text, setText] = useState<string | null>(null);
  const tidy = (s: string) => (/[a-z0-9]/i.test(s) ? caseName(s, style) : ""); // blank stays blank (saving asks for an id)
  return (
    <Input
      value={text !== null && tidy(text) === value ? text : value}
      disabled={disabled}
      autoCapitalize="none"
      onChange={(e) => {
        setText(e.target.value);
        onChange(tidy(e.target.value));
      }}
      onBlur={() => setText(null)}
    />
  );
}

const lines = (s: string) => s.split("\n").map((x) => x.trim()).filter(Boolean);

export default function WorkspacePage() {
  useTabTitle("workspace.config");
  const { config, saveConfig, toast, isAdmin, confirm, lang } = useVault();
  const say = useSay();
  const [draft, setDraft] = useState<WorkspaceConfig>(config);
  const [tab, setTab] = useState<TabId>("general");
  const [busy, setBusy] = useState(false);
  const [cfResource, setCfResource] = useState<ResourceKey>("strategies");
  const [importText, setImportText] = useState("");
  const strategies = useFetch<{ items: Strategy[] }>("r/strategies?limit=1000");
  // Reset the draft whenever the saved config changes (derived-state pattern).
  const [base, setBase] = useState(config);
  if (base !== config) {
    setBase(config);
    setDraft(config);
  }
  const dirty = JSON.stringify(draft) !== JSON.stringify(config);
  const set = <K extends keyof WorkspaceConfig>(k: K, v: WorkspaceConfig[K]) => setDraft((d) => ({ ...d, [k]: v }));

  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => { if (dirty) e.preventDefault(); };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  if (!isAdmin) return <div className="text-xs text-v-err">403: workspace.config is admin-only</div>;

  const save = async () => {
    // guard: duplicated ids break lookups
    for (const [name, arr] of [["stage", draft.stages], ["entry kind", draft.entryKinds], ["verdict", draft.verdicts]] as const) {
      const ids = (arr as { id: string }[]).map((x) => x.id);
      const dupe = ids.find((x, i) => ids.indexOf(x) !== i);
      if (dupe) return toast(`duplicate ${name} id "${dupe}"`, "err");
      if (ids.some((x) => !x)) return toast(`every ${name} needs an id`, "err");
    }
    const orphaned = (strategies.data?.items ?? []).filter((s) => !draft.stages.some((st) => st.id === s.stage));
    if (orphaned.length && !(await confirm(`${orphaned.length} strateg${orphaned.length === 1 ? "y is" : "ies are"} in a stage you removed (${[...new Set(orphaned.map((s) => s.stage))].join(", ")}). They'll show under __unstaged__ until moved. Save anyway?`, false))) return;
    setBusy(true);
    try {
      const clean = { ...draft, stages: draft.stages.map((st) => ({ ...st, gates: st.gates.map((g) => g.trim()).filter(Boolean) })) };
      await saveConfig(clean, `updated workspace: ${tab}`);
      toast("workspace.config saved for everyone");
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), "err");
    } finally {
      setBusy(false);
    }
  };

  const LISTS: { key: keyof WorkspaceConfig; label: string }[] = [
    { key: "styles", label: "strategy styles" },
    { key: "timeframes", label: "timeframes" },
    { key: "sessions", label: "sessions" },
    { key: "statuses", label: "strategy statuses" },
    { key: "runTypes", label: "experiment run types" },
    { key: "samples", label: "sample types" },
    { key: "barTypes", label: "bar types" },
    { key: "rollMethods", label: "roll methods" },
    { key: "adjustments", label: "back-adjustment methods" },
    { key: "vendors", label: "data vendors" },
  ];

  return (
    <>
      <PageHeader
        path={["workspace.config"]}
        title="workspace.config"
        sub="workspace-wide schema & vocabulary — changes apply to every member"
        actions={
          <>
            {dirty && <Chip color="var(--v-warn)">● unsaved</Chip>}
            <Btn size="sm" variant="ghost" disabled={!dirty} onClick={() => setDraft(config)}>revert</Btn>
            <Btn variant="primary" disabled={!dirty || busy} onClick={save}>{busy ? say("writing…", "saving…") : say(":w save", "save changes")}</Btn>
          </>
        }
      />
      <TabBar<TabId>
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "general", label: "general" },
          { id: "stages", label: `pipeline stages (${draft.stages.length})` },
          { id: "kinds", label: `entry kinds (${draft.entryKinds.length})` },
          { id: "verdicts", label: "verdicts" },
          { id: "lists", label: "vocabularies" },
          { id: "instruments", label: `instruments (${draft.instruments.length})` },
          { id: "tags", label: "tags" },
          { id: "metrics", label: `metrics (${draft.metrics.length})` },
          { id: "fields", label: "custom fields" },
          { id: "backup", label: "import / export" },
        ]}
      />
      <div className="mt-4">
        {tab === "general" && (
          <div className="space-y-4">
            <Panel title="identity">
              <div className="grid gap-v sm:grid-cols-2">
                <Field label="name" type="str" hint="shown in the title bar"><Input value={draft.name} onChange={(e) => set("name", e.target.value)} /></Field>
                <Field label="tagline" type="str"><Input value={draft.tagline} onChange={(e) => set("tagline", e.target.value)} /></Field>
              </div>
            </Panel>
            <div>
              <div className="mb-1 text-xs text-v-accent">motd <span className="text-v-cmt">— message of the day on everyone&apos;s dashboard</span></div>
              <MarkdownEditor value={draft.motd} onChange={(v) => set("motd", v)} filename="MOTD.md" minHeight={160} />
            </div>
          </div>
        )}

        {tab === "stages" && (
          <Panel title="pipeline stages — order = pipeline order">
            <ListEditor
              items={draft.stages}
              onChange={(v) => set("stages", v)}
              blank={() => ({ id: `stage-${draft.stages.length + 1}`, label: "New stage", color: "#7aa2f7", description: "", gates: [] })}
              addLabel="+ stage"
              render={(s, setS) => (
                <div className="grid gap-2 md:grid-cols-6">
                  <Field label="id" type="slug" className="md:col-span-1" hint={`${(strategies.data?.items ?? []).filter((x) => x.stage === s.id).length} strategies`}>
                    <IdInput style="kebab" value={s.id} onChange={(id) => setS({ ...s, id })} />
                  </Field>
                  <Field label="label" className="md:col-span-2"><Input value={s.label} onChange={(e) => setS({ ...s, label: e.target.value })} /></Field>
                  <Field label="color" className="md:col-span-1"><input type="color" value={s.color} onChange={(e) => setS({ ...s, color: e.target.value })} /></Field>
                  <Field label="description" className="md:col-span-2"><Input value={s.description} onChange={(e) => setS({ ...s, description: e.target.value })} /></Field>
                  <Field label="gates" type="list[str]" hint="promotion checklist — one item per line" className="md:col-span-6">
                    <Textarea rows={Math.max(2, s.gates.length + 1)} value={s.gates.join("\n")} onChange={(e) => setS({ ...s, gates: e.target.value.split("\n").filter((x, i, a) => x.trim() || i === a.length - 1) })} />
                  </Field>
                </div>
              )}
            />
          </Panel>
        )}

        {tab === "kinds" && (
          <Panel title="journal entry kinds & templates">
            <ListEditor
              items={draft.entryKinds}
              onChange={(v) => set("entryKinds", v)}
              blank={() => ({ id: `kind-${draft.entryKinds.length + 1}`, label: "New kind", icon: "📄", color: "#a9b1d6", template: "" })}
              addLabel="+ kind"
              render={(k, setK) => (
                <div className="grid gap-2 md:grid-cols-6">
                  <Field label="id" type="slug"><IdInput style="kebab" value={k.id} onChange={(id) => setK({ ...k, id })} /></Field>
                  <Field label="icon" type="emoji"><Input value={k.icon} onChange={(e) => setK({ ...k, icon: e.target.value })} /></Field>
                  <Field label="label" className="md:col-span-2"><Input value={k.label} onChange={(e) => setK({ ...k, label: e.target.value })} /></Field>
                  <Field label="color"><input type="color" value={k.color} onChange={(e) => setK({ ...k, color: e.target.value })} /></Field>
                  <div className="flex items-end"><Chip color={k.color}>{k.icon} {k.label}</Chip></div>
                  <Field label="template" type="markdown" className="md:col-span-6" hint="pre-fills new entries of this kind">
                    <Textarea rows={5} value={k.template} onChange={(e) => setK({ ...k, template: e.target.value })} />
                  </Field>
                </div>
              )}
            />
          </Panel>
        )}

        {tab === "verdicts" && (
          <Panel title="experiment verdicts">
            <ListEditor
              items={draft.verdicts}
              onChange={(v) => set("verdicts", v)}
              blank={() => ({ id: `verdict-${draft.verdicts.length + 1}`, label: "New", color: "#a9b1d6" })}
              render={(x, setX) => (
                <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
                  <Field label="id"><IdInput style="kebab" value={x.id} onChange={(id) => setX({ ...x, id })} /></Field>
                  <Field label="label"><Input value={x.label} onChange={(e) => setX({ ...x, label: e.target.value })} /></Field>
                  <Field label="color"><input type="color" value={x.color} onChange={(e) => setX({ ...x, color: e.target.value })} /></Field>
                  <div className="flex items-end"><Chip color={x.color}>{x.label}</Chip></div>
                </div>
              )}
            />
          </Panel>
        )}

        {tab === "lists" && (
          <div className="grid gap-v md:grid-cols-2 xl:grid-cols-3">
            {LISTS.map(({ key, label }) => (
              <Panel key={key} title={label} actions={<span className="text-v-cmt">one per line</span>}>
                <ListText value={draft[key] as string[]} onChange={(v) => set(key, v as never)} />
              </Panel>
            ))}
          </div>
        )}

        {tab === "instruments" && (
          <Panel title="contract specifications" actions={<Btn size="sm" onClick={async () => { if (await confirm("Replace the instrument list with the built-in defaults?", false)) set("instruments", DEFAULT_CONFIG.instruments); }}>reset to defaults</Btn>}>
            <div className="overflow-x-auto">
              <table className="min-w-full text-xs">
                <thead className="text-left text-v-muted">
                  <tr>{["symbol", "name", "exchange", "asset class", "tick size", "$ / tick", "micro", "hours", ""].map((h) => <th key={h} className="py-1 pr-2 font-normal">{h}</th>)}</tr>
                </thead>
                <tbody>
                  {draft.instruments.map((ins, i) => {
                    const up = (p: Partial<Instrument>) => set("instruments", draft.instruments.map((x, j) => (j === i ? { ...x, ...p } : x)));
                    return (
                      <tr key={i}>
                        <td className="pr-2 py-0.5"><Input className="w-20" value={ins.symbol} onChange={(e) => up({ symbol: e.target.value.toUpperCase() })} /></td>
                        <td className="pr-2"><Input className="w-48" value={ins.name} onChange={(e) => up({ name: e.target.value })} /></td>
                        <td className="pr-2"><Input className="w-20" value={ins.exchange} onChange={(e) => up({ exchange: e.target.value })} /></td>
                        <td className="pr-2"><Input className="w-28" value={ins.assetClass} onChange={(e) => up({ assetClass: e.target.value })} /></td>
                        <td className="pr-2"><Input className="w-24" type="number" step="any" value={ins.tickSize} onChange={(e) => up({ tickSize: Number(e.target.value) })} /></td>
                        <td className="pr-2"><Input className="w-24" type="number" step="any" value={ins.tickValue} onChange={(e) => up({ tickValue: Number(e.target.value) })} /></td>
                        <td className="pr-2"><Input className="w-16" value={ins.micro ?? ""} onChange={(e) => up({ micro: e.target.value.toUpperCase() || undefined })} /></td>
                        <td className="pr-2"><Input className="w-52" value={ins.hours} onChange={(e) => up({ hours: e.target.value })} /></td>
                        <td><button className="px-1 text-v-muted hover:text-v-err" onClick={() => set("instruments", draft.instruments.filter((_, j) => j !== i))}>✕</button></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="mt-2"><Btn size="sm" onClick={() => set("instruments", [...draft.instruments, { symbol: "", name: "", exchange: "CME", assetClass: "", tickSize: 0.01, tickValue: 1, currency: "USD", hours: "" }])}>+ instrument</Btn></div>
          </Panel>
        )}

        {tab === "tags" && (
          <Panel title="tag palette (tags not listed here still work, in the default color)">
            <ListEditor
              items={draft.tags}
              onChange={(v) => set("tags", v)}
              blank={() => ({ name: "new-tag", color: "#2ac3de" })}
              addLabel="+ tag"
              render={(t, setT) => (
                <div className="grid grid-cols-3 gap-2">
                  <Field label="name"><Input value={t.name} onChange={(e) => setT({ ...t, name: e.target.value.replace(/\s+/g, "-").toLowerCase() })} /></Field>
                  <Field label="color"><input type="color" value={t.color} onChange={(e) => setT({ ...t, color: e.target.value })} /></Field>
                  <div className="flex items-end"><Chip color={t.color}>#{t.name}</Chip></div>
                </div>
              )}
            />
          </Panel>
        )}

        {tab === "metrics" && (
          <Panel title="experiment metrics — built-ins are auto-computed from trade logs; add your own (e.g. walk-forward efficiency, IC, capacity)">
            <ListEditor<MetricDef>
              items={draft.metrics}
              onChange={(v) => set("metrics", v)}
              blank={() => ({ key: `custom_${draft.metrics.length + 1}`, label: "Custom metric", format: "num", higherIsBetter: true })}
              addLabel="+ metric"
              render={(m, setM) => (
                <div className="grid items-end gap-2 md:grid-cols-5">
                  <Field label="key" type={m.builtin ? "builtin" : "str"}><IdInput style="snake" value={m.key} disabled={m.builtin} onChange={(key) => setM({ ...m, key })} /></Field>
                  <Field label="label"><Input value={m.label} onChange={(e) => setM({ ...m, label: e.target.value })} /></Field>
                  <Field label="format"><Select value={m.format} onChange={(v) => setM({ ...m, format: v as MetricDef["format"] })} options={["money", "pct", "ratio", "int", "num"]} /></Field>
                  <Toggle checked={m.higherIsBetter} onChange={(v) => setM({ ...m, higherIsBetter: v })} label={m.higherIsBetter ? "higher is better" : "lower is better"} />
                  {m.builtin && <span className="text-[11px] text-v-cmt">{lang.comment} built-in (removing just re-adds it at the end)</span>}
                </div>
              )}
            />
          </Panel>
        )}

        {tab === "fields" && (
          <Panel
            title="custom fields — add your own typed fields to any record"
            actions={<div className="w-40"><Select value={cfResource} onChange={(v) => setCfResource(v as ResourceKey)} options={["strategies", "entries", "experiments", "datasets"]} /></div>}
          >
            <ListEditor<CustomField>
              items={draft.customFields[cfResource]}
              onChange={(v) => set("customFields", { ...draft.customFields, [cfResource]: v })}
              blank={() => ({ key: `field_${draft.customFields[cfResource].length + 1}`, label: "New field", type: "text" })}
              addLabel={`+ field on ${cfResource}`}
              render={(f, setF) => (
                <div className="grid items-end gap-2 md:grid-cols-6">
                  <Field label="key" type="snake_case"><IdInput style="snake" value={f.key} onChange={(key) => setF({ ...f, key })} /></Field>
                  <Field label="label" className="md:col-span-2"><Input value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} /></Field>
                  <Field label="type">
                    <Select value={f.type} onChange={(v) => setF({ ...f, type: v as CustomFieldType })} options={["text", "longtext", "number", "select", "multiselect", "bool", "date", "url"]} />
                  </Field>
                  <Toggle checked={!!f.required} onChange={(v) => setF({ ...f, required: v })} label="required" />
                  <div />
                  {(f.type === "select" || f.type === "multiselect") && (
                    <Field label="options" type="csv" className="md:col-span-3"><Input value={(f.options ?? []).join(", ")} onChange={(e) => setF({ ...f, options: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) })} /></Field>
                  )}
                  <Field label="help" type="str" className="md:col-span-3"><Input value={f.help ?? ""} onChange={(e) => setF({ ...f, help: e.target.value })} /></Field>
                </div>
              )}
            />
            <div className="mt-3 text-[11px] text-v-cmt">{lang.comment} examples: &quot;broker&quot; (select), &quot;capacity_usd&quot; (number), &quot;notebook_url&quot; (url), &quot;wfo_windows&quot; (number) on experiments; &quot;source_paper&quot; (url) on entries.</div>
          </Panel>
        )}

        {tab === "backup" && (
          <div className="grid gap-v lg:grid-cols-2">
            <Panel title="export">
              <div className="space-y-2 text-xs">
                <div className="text-v-muted">Full vault backup: config, strategies, journal, experiments (with trades), datasets, comments.</div>
                <a href="/api/vault/export" download className="inline-flex rounded-v bg-v-accent px-3 py-1 text-xs font-semibold text-v-bg">⤓ export everything (.json)</a>
                <div className="pt-2 text-v-muted">Just this workspace configuration (share a template with another group):</div>
                <Btn onClick={() => {
                  const blob = new Blob([JSON.stringify(config, null, 2)], { type: "application/json" });
                  const a = document.createElement("a");
                  a.href = URL.createObjectURL(blob);
                  a.download = "workspace.config.json";
                  a.click();
                }}>⤓ workspace.config.json</Btn>
              </div>
            </Panel>
            <Panel title="import workspace.config">
              <Textarea rows={10} value={importText} onChange={(e) => setImportText(e.target.value)} placeholder='{"stages": [...], "entryKinds": [...] }' />
              <div className="mt-2 flex gap-2">
                <Btn onClick={() => {
                  try {
                    const parsed = JSON.parse(importText);
                    const cfg = parsed.config ?? parsed;
                    setDraft({ ...draft, ...cfg });
                    toast("loaded into draft — review, then :w save", "info");
                  } catch (e) { toast(`invalid JSON: ${e instanceof Error ? e.message : e}`, "err"); }
                }}>load into draft</Btn>
                <Btn variant="danger" onClick={async () => { if (await confirm("Load factory defaults into the draft?", false)) setDraft({ ...DEFAULT_CONFIG }); }}>factory defaults</Btn>
              </div>
            </Panel>
          </div>
        )}
      </div>
    </>
  );
}

function ListText({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [text, setText] = useState(value.join("\n"));
  // follow outside changes (revert, import) without fighting what is being typed
  if (lines(text).join("\n") !== lines(value.join("\n")).join("\n")) setText(value.join("\n"));
  return <Textarea rows={Math.min(14, Math.max(4, value.length + 1))} value={text} onChange={(e) => { setText(e.target.value); onChange(lines(e.target.value)); }} />;
}
