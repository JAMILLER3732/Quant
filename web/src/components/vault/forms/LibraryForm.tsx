"use client";

import { useRef, useState } from "react";
import clsx from "clsx";
import { useFetch } from "@/lib/vault/client";
import { SECTIONS, sectionById, STARTERS, TOPICS } from "@/lib/vault/library";
import { toTex } from "@/lib/vault/texify";
import type { LibraryItem, Strategy } from "@/lib/vault/types";
import Formula from "../Formula";
import MarkdownEditor from "../MarkdownEditor";
import MathMarkdown from "../MathMarkdown";
import { useVault } from "../VaultContext";
import { Btn, Combo, Field, Input, Panel, Select, TagInput, Textarea, Toggle, useSay } from "../ui";

export type LibraryDraft = Partial<LibraryItem>;

/** Buttons that drop a piece of formula at the cursor, for people who don't know the notation. */
const PIECES: { label: string; title: string; insert: string }[] = [
  { label: "a ÷ b", title: "fraction", insert: "(a) / (b)" },
  { label: "x²", title: "power", insert: "^2" },
  { label: "xₜ", title: "small letter below", insert: "_t" },
  { label: "√", title: "square root", insert: "sqrt(x)" },
  { label: "Σ", title: "add up a list", insert: "sum(x_i, i = 1, n)" },
  { label: "|x|", title: "size without the sign", insert: "abs(x)" },
  { label: "μ", title: "average (mu)", insert: "mu" },
  { label: "σ", title: "standard deviation (sigma)", insert: "sigma" },
  { label: "≥", title: "at least", insert: " >= " },
  { label: "≈", title: "roughly equal", insert: " ~= " },
];

export default function LibraryForm({
  initial,
  onSubmit,
  onCancel,
  draftKey,
}: {
  initial: LibraryDraft;
  onSubmit: (d: LibraryDraft) => Promise<void>;
  onCancel?: () => void;
  draftKey?: string;
}) {
  const { config, toast, lang, me } = useVault();
  const say = useSay();
  const strategies = useFetch<{ items: Strategy[] }>("r/strategies?limit=500&sort=name&dir=asc");
  const [d, setD] = useState<LibraryDraft>({ title: "", section: "note", topic: "", summary: "", formula: "", content_md: "", tags: [], visibility: "team", pinned: false, strategy_id: null, ...initial });
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const set = <K extends keyof LibraryDraft>(k: K, v: LibraryDraft[K]) => setD((x) => ({ ...x, [k]: v }));
  const formula = d.formula ?? "";
  // only the author decides who sees a page
  const mine = !initial.id || initial.created_by === me.id;

  const insert = (piece: string) => {
    const el = box.current;
    const s = el?.selectionStart ?? formula.length, e = el?.selectionEnd ?? formula.length;
    set("formula", formula.slice(0, s) + piece + formula.slice(e));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(s + piece.length, s + piece.length);
    });
  };

  const submit = async () => {
    if (busy) return;
    if (!d.title?.trim()) return toast("give it a title first", "err");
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
    <div className="space-y-4">
      <Panel title={say("frontmatter", "about this page")}>
        <div className="grid gap-v md:grid-cols-6">
          <div className="md:col-span-6">
            <div className="mb-1 text-xs font-semibold text-v-fg">Where does it go?</div>
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Where does it go?">
              {SECTIONS.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  role="radio"
                  aria-checked={d.section === s.id}
                  onClick={() =>
                    // Swap the starting text along with the section, unless something was written.
                    setD((x) => {
                      const untouched = !x.content_md?.trim() || Object.values(STARTERS).includes(x.content_md);
                      return { ...x, section: s.id, content_md: untouched ? STARTERS[s.id] : x.content_md };
                    })
                  }
                  className={clsx("vm-pick", d.section === s.id && "on")}
                >
                  <b><span className="hidden sm:inline">{s.icon} </span>{s.tab}</b>
                  <span className="hidden sm:block">{s.blurb}</span>
                </button>
              ))}
            </div>
          </div>
          <Field label="title" type="str" className="md:col-span-4">
            <Input value={d.title} onChange={(e) => set("title", e.target.value)} placeholder={d.section === "math" ? "e.g. Overnight range ratio" : d.section === "methodology" ? "e.g. How I test an opening range idea" : "e.g. What I learned about VWAP reversals"} autoFocus />
          </Field>
          <Field label="topic" type="str" className="md:col-span-2">
            <Combo id="library-topics" value={d.topic ?? ""} onChange={(v) => set("topic", v)} options={TOPICS} placeholder="e.g. Volatility" />
          </Field>
          <Field label="card_summary" type="str" className="md:col-span-6" hint="shown under the title in the list">
            <Input value={d.summary} onChange={(e) => set("summary", e.target.value)} placeholder="In one sentence, in plain words" />
          </Field>
          {(d.section === "math" || formula !== "") && (
            <div className="md:col-span-6">
              <Field label="formula" type="tex">
                <Textarea ref={box} rows={2} spellCheck={false} value={formula} onChange={(e) => set("formula", e.target.value)} placeholder="sharpe = mean(r) / stdev(r) * sqrt(252)" className="font-mono" />
              </Field>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {PIECES.map((p) => (
                  <button key={p.label} type="button" title={p.title} aria-label={p.title} onClick={() => insert(p.insert)} className="vm-piece">
                    {p.label}
                  </button>
                ))}
              </div>
              <div className="vm-preview mt-2" aria-live="polite">
                {formula.trim() ? (
                  <>
                    <Formula src={formula} />
                    {!toTex(formula).ok && <div className="mt-1 text-[11px] text-v-warn">Not finished yet, or a symbol I can&apos;t read. It will be shown as typed.</div>}
                  </>
                ) : (
                  <span className="text-xs text-v-cmt">Your formula shows here as you type</span>
                )}
              </div>
            </div>
          )}
          <Field label="strategy" type="Strategy?" className="md:col-span-2">
            <Select
              value={d.strategy_id ? String(d.strategy_id) : ""}
              onChange={(v) => set("strategy_id", v ? Number(v) : null)}
              placeholder={`— ${lang.nil} —`}
              options={(strategies.data?.items ?? []).map((s) => ({ value: String(s.id), label: s.name }))}
            />
          </Field>
          <Field label="tags" type="list[str]" className="md:col-span-4">
            <TagInput value={d.tags ?? []} onChange={(v) => set("tags", v)} suggestions={config.tags.map((t) => t.name)} />
          </Field>
          <div className="flex flex-wrap items-center gap-4 md:col-span-6">
            {mine && <Toggle checked={d.visibility === "private"} onChange={(v) => set("visibility", v ? "private" : "team")} label={d.visibility === "private" ? "🔒 private (only you)" : "👥 visible to team"} />}
            <Toggle checked={!!d.pinned} onChange={(v) => set("pinned", v)} label="★ pinned" />
          </div>
        </div>
      </Panel>
      <MarkdownEditor
        value={d.content_md ?? ""}
        onChange={(v) => set("content_md", v)}
        onSave={submit}
        draftKey={draftKey}
        filename={`${(d.title || "untitled").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40)}.md`}
        minHeight={320}
        math
        Preview={MathMarkdown}
      />
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] text-v-cmt">Formulas inside the text go between $$ signs, like $$average win / average loss$$</span>
        <div className="flex shrink-0 gap-2">
          {onCancel && <Btn variant="ghost" onClick={onCancel}>{say(":q! discard", "cancel")}</Btn>}
          <Btn variant="primary" disabled={busy} onClick={submit}>{busy ? "saving…" : say(":w save", `save ${sectionById(d.section ?? "note").one}`)}</Btn>
        </div>
      </div>
    </div>
  );
}
